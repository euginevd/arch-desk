import { AssistantMark, Notice } from "@arch-desk/ui";
import { type ReactNode, useEffect, useRef, useState } from "react";
import type { WorkRequest } from "../../api";
import "../DraftPage.css";
import { SayBox } from "./SayBox";

/** What they and the desk said, laid out like the talk on a draft design, and the box to say more. */
export function Talk({
  turns,
  open,
  busy,
  ready,
  picks,
  onSay,
}: {
  turns: WorkRequest["talk"];
  /** The desk can answer now. */
  open: boolean;
  busy: boolean;
  /** Nothing is missing. */
  ready: boolean;
  /** The answers to pick from, under the desk's question. */
  picks: ReactNode;
  onSay: (words: string) => Promise<boolean>;
}) {
  const [text, setText] = useState("");
  const [saying, setSaying] = useState<string | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const last = turns.at(-1);
  const working = saying !== null || last?.status === "waiting";
  const seen = `${String(turns.length)} ${String(last?.status)} ${saying ?? ""}`;
  useEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [seen]);
  const go = async () => {
    const words = text.trim();
    if (!words || busy || working) return;
    setText("");
    setSaying(words);
    // One that didn't go comes back, so nothing they typed is lost.
    if (!(await onSay(words))) setText(words);
    setSaying(null);
  };
  return (
    <div className={`request-talk${ready ? " is-ready" : ""}`}>
      <div className="draft-said" aria-live="polite" ref={list}>
        {turns.map((turn) => (
          <div key={turn.id} className="draft-turn">
            <p className="draft-mine">{turn.said}</p>
            {turn.reply && (
              <div className="draft-desk">
                <AssistantMark size={22} />
                <p>{turn.reply}</p>
              </div>
            )}
            {turn.status === "failed" && <Notice tone="warn">{turn.problem}</Notice>}
          </div>
        ))}
        {saying !== null && last?.said !== saying && <p className="draft-mine">{saying}</p>}
        {working && (
          <p className="draft-working" role="status">
            <AssistantMark size={18} working /> Thinking…
          </p>
        )}
      </div>
      {!working && picks}
      {open && (
        <SayBox
          label="Your answer"
          placeholder={
            ready
              ? "Tell the desk what to change"
              : picks
                ? "Or answer in your own words"
                : "Type your answer"
          }
          value={text}
          busy={busy || working}
          onChange={setText}
          onSend={() => {
            void go();
          }}
        />
      )}
    </div>
  );
}

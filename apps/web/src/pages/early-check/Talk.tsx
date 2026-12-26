import { AssistantMark, Button, Notice } from "@arch-desk/ui";
import { ArrowUp } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { WorkRequest } from "../../api";
import "../../components/AskBox.css";
import "../DraftPage.css";

/** What they and the desk said, laid out like the talk on a draft design, and the box to say more. */
export function Talk({
  turns,
  open,
  busy,
  ready,
  onSay,
}: {
  turns: WorkRequest["talk"];
  /** The desk can answer now. */
  open: boolean;
  busy: boolean;
  /** Nothing is missing. */
  ready: boolean;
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
      {open && (
        <form
          className="draft-form"
          onSubmit={(event) => {
            event.preventDefault();
            void go();
          }}
        >
          <textarea
            aria-label="Your answer"
            rows={1}
            maxLength={2000}
            placeholder="Answer, or tell the desk what to change"
            value={text}
            onChange={(event) => {
              setText(event.target.value);
            }}
            onKeyDown={(event) => {
              if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
              event.preventDefault();
              void go();
            }}
          />
          <Button
            type="submit"
            aria-label="Send"
            className="ask-send"
            disabled={busy || working || !text.trim()}
          >
            <ArrowUp size={19} strokeWidth={2} aria-hidden="true" />
          </Button>
        </form>
      )}
    </div>
  );
}

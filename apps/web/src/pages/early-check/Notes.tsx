import { type ReactNode, useEffect, useRef, useState } from "react";
import type { WorkRequest } from "../../api";
import { when } from "../../when";
import { SayBox } from "./SayBox";

/** What the sponsor and whoever asked said to each other. It stays with the request. */
export function Notes({
  notes,
  to,
  busy,
  onSend,
  starter = null,
  asker = false,
  children,
}: {
  notes: WorkRequest["notes"];
  /** Who reads what's written here, or null when nothing more can be. */
  to: string | null;
  busy: boolean;
  onSend: (words: string) => Promise<boolean>;
  /** A question the desk suggests asking. */
  starter?: string | null;
  /** This is whoever raised the request. */
  asker?: boolean;
  children?: ReactNode;
}) {
  const [words, setWords] = useState("");
  // The newest message is the one to read, so a long list opens at its end.
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [notes.length]);
  if (!notes.length && !to) return null;
  // Only the sponsor asks, so only whoever asked for this is ever answering.
  const answering = asker && notes.length > 0 && !notes.at(-1)?.own;
  const send = async () => {
    if (await onSend(words.trim())) setWords("");
  };
  return (
    <section className="request-notes" aria-label="Messages">
      {children}
      {notes.length > 0 && (
        <ol ref={list}>
          {notes.map((each) => (
            <li key={each.id} className={each.own ? "is-own" : undefined}>
              <small>
                {each.own ? "You" : each.by}, {when(each.at)}
              </small>
              <p>{each.words}</p>
            </li>
          ))}
        </ol>
      )}
      {to && (
        <>
          <SayBox
            label={`Message ${to}`}
            placeholder={answering ? `Answer ${to}` : `Write to ${to}`}
            value={words}
            busy={busy}
            onChange={setWords}
            onSend={() => {
              void send();
            }}
          />
          {starter && !words && (
            <button
              type="button"
              className="request-link"
              onClick={() => {
                setWords(starter);
              }}
            >
              Use the suggested question
            </button>
          )}
        </>
      )}
    </section>
  );
}

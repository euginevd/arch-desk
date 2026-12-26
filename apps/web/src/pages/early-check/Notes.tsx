import { Button, Field, Textarea } from "@arch-desk/ui";
import { type ReactNode, useState } from "react";
import type { WorkRequest } from "../../api";
import { when } from "../../when";

/** What the sponsor and whoever asked said to each other. It stays with the request. */
export function Notes({
  notes,
  to,
  busy,
  onSend,
  starter = null,
  children,
}: {
  notes: WorkRequest["notes"];
  /** Who reads what's written here, or null when nothing more can be. */
  to: string | null;
  busy: boolean;
  onSend: (words: string) => Promise<boolean>;
  /** A question the desk suggests asking. */
  starter?: string | null;
  children?: ReactNode;
}) {
  const [words, setWords] = useState("");
  if (!notes.length && !to) return null;
  const answering = notes.length > 0 && !notes.at(-1)?.own;
  const send = async () => {
    if (await onSend(words.trim())) setWords("");
  };
  return (
    <section className="request-notes" aria-label="Messages">
      {children}
      {notes.length > 0 && (
        <ol>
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
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void send();
          }}
        >
          <Field
            label={answering ? `Answer ${to}` : `Message ${to}`}
            hint="It stays with the request."
          >
            <Textarea
              rows={2}
              maxLength={2000}
              value={words}
              onChange={(event) => {
                setWords(event.target.value);
              }}
            />
          </Field>
          <div>
            <Button type="submit" variant="secondary" disabled={busy || !words.trim()}>
              Send
            </Button>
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
          </div>
        </form>
      )}
    </section>
  );
}

import { Avatar, Button, classes, ErrorNotice, Field, LinkButton, Textarea } from "@arch-desk/ui";
import { type ReactNode, type Ref, useEffect, useRef, useState } from "react";
import type { DesignComment } from "../../api";
import { useChange } from "../../use-loaded";
import type { Comments } from "./use-comments";
import { at } from "./words";
import "./comments.css";

export const MOST = 2000;

/** What it's on, in a few words, for someone who can't see it beside the design. */
export const aboutWords = ({ quote, heading }: Pick<DesignComment, "quote" | "heading">) =>
  quote ?? (heading ? `The whole of ${heading}` : "The start of the design");

/** Said when a comment can't be shown on its words. */
function Moved({ comment: { place, version, quote } }: { comment: DesignComment }) {
  if (!place) return <p className="comment-moved">The words it was on have been deleted.</p>;
  if (!place.changed) return null;
  return (
    <p className="comment-moved">
      {quote === null ? "This section has gone" : "These words have changed"} since version{" "}
      {version}.
    </p>
  );
}

interface CommentProps {
  comment: DesignComment;
  comments: Comments;
  canWrite: boolean;
  /** The one the person is looking at. */
  open?: boolean;
  /** Shows its words on the page. Without it, the words are only text. */
  onShow?: () => void;
  /** A link to it in the design, from the messages. */
  link?: ReactNode;
  box?: Ref<HTMLElement>;
}

/** One comment and its replies. The same in the design and in the messages. */
export function Comment(props: CommentProps) {
  const { comment, comments, canWrite, open = false, onShow, link, box } = props;
  const { id, notes, resolved } = comment;
  const [replying, setReplying] = useState(false);
  const change = useChange();
  const words = aboutWords(comment);
  return (
    <article
      ref={box}
      className={classes("comment", open && "comment-open", resolved && "comment-done")}
      aria-label={`Comment on: ${words}`}
      tabIndex={-1}
    >
      {onShow ? (
        <button type="button" className="comment-on" aria-pressed={open} onClick={onShow}>
          {words}
        </button>
      ) : (
        <p className="comment-on">{words}</p>
      )}
      <Moved comment={comment} />
      {link}
      <ol className="comment-notes">
        {notes.map((note) => (
          <li key={note.id}>
            <Avatar name={note.by} />
            <div>
              <p className="comment-by">
                <b>{note.mine ? "You" : note.by}</b>
                <time dateTime={note.at}>{at(note.at)}</time>
                {note.unread && <span className="comment-new">New</span>}
              </p>
              <p className="comment-words">{note.words}</p>
            </div>
          </li>
        ))}
      </ol>
      {resolved && (
        <p className="comment-resolved">
          Resolved by {resolved.by}, {at(resolved.at)}
        </p>
      )}
      {change.error && <ErrorNotice>{change.error}</ErrorNotice>}
      {canWrite &&
        (replying && !resolved ? (
          <Write
            label="Your reply"
            send="Reply"
            onSend={(said) => comments.reply(id, said)}
            onClose={() => {
              setReplying(false);
            }}
          />
        ) : (
          <div className="comment-acts">
            {!resolved && (
              <LinkButton
                className="small"
                onClick={() => {
                  setReplying(true);
                }}
              >
                Reply
              </LinkButton>
            )}
            <LinkButton
              className="small"
              disabled={change.busy}
              onClick={() => void change.run(() => comments.resolve(id, !resolved))}
            >
              {resolved ? "Open again" : "Resolve"}
            </LinkButton>
          </div>
        ))}
    </article>
  );
}

interface WriteProps {
  label: string;
  send: string;
  onSend: (words: string) => Promise<unknown>;
  onClose: () => void;
}

/** A small box to write in. It keeps what was typed when sending it fails. */
export function Write({ label, send, onSend, onClose }: WriteProps) {
  const [words, setWords] = useState("");
  const { busy, error, run } = useChange();
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    // Not scrolled to: the words it's about are on the screen already, or near it.
    box.current?.focus({ preventScroll: true });
    box.current?.scrollIntoView({ block: "nearest" });
  }, []);
  return (
    <form
      className="comment-write"
      onSubmit={(event) => {
        event.preventDefault();
        void run(() => onSend(words.trim())).then((sent) => {
          if (sent) onClose();
        });
      }}
    >
      <Field label={label}>
        <Textarea
          ref={box}
          rows={3}
          required
          maxLength={MOST}
          value={words}
          onChange={(event) => {
            setWords(event.target.value);
          }}
        />
      </Field>
      {error && <ErrorNotice>{error}</ErrorNotice>}
      <div className="comment-acts">
        <Button type="submit" variant="secondary" small disabled={busy || !words.trim()}>
          {send}
        </Button>
        <LinkButton className="small" onClick={onClose}>
          Cancel
        </LinkButton>
      </div>
    </form>
  );
}

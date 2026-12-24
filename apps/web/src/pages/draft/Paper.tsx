import { Button, LinkButton, Notice, Textarea } from "@arch-desk/ui";
import { Check, CircleAlert, Quote } from "lucide-react";
import { useState } from "react";
import type { Draft, DraftSection, Original } from "../../api";
import { Markdown } from "../design/Markdown";
import { Compare } from "./Compare";
import { useSaved } from "./use-saved";
import { gapsOf, isUnknown, type Say } from "./words";

const LOOK = {
  "in-document": "in-document",
  "to-check": "to-check",
  done: "done",
  empty: "blank",
} as const;

const STATE = {
  "in-document": "In your document",
  "to-check": "Check this",
  done: "Checked",
  empty: "Still to write",
} as const;

/** How far along it is: what's accepted, what's to check, and what a review still needs. */
export function Progress({ draft }: { draft: Draft }) {
  const { sections } = draft;
  const is = (...states: DraftSection["state"][]) =>
    sections.filter((each) => states.includes(each.state)).length;
  const gaps = gapsOf(draft);
  const needed = gaps.filter((each) => each.needed).length;
  const check = is("to-check");
  const unknown = sections.filter(isUnknown).length;
  const accepted = is("done", "in-document") - unknown;
  const rest = [
    check > 0 && `${String(check)} to check`,
    needed > 0 && `${String(needed)} needed`,
    gaps.length > needed && `${String(gaps.length - needed)} can wait`,
    unknown > 0 && `${String(unknown)} not known yet`,
  ].filter((each) => typeof each === "string");
  return (
    <div className="draft-progress">
      <span className="draft-bar" aria-hidden="true">
        {sections.map((each) => (
          <i key={each.id} className={isUnknown(each) ? "unknown" : LOOK[each.state]} />
        ))}
      </span>
      <p role="status">
        <b>
          {accepted} of {accepted + unknown + check + gaps.length} accepted
        </b>
        {rest.map((each) => (
          <span key={each}>{each}</span>
        ))}
      </p>
    </div>
  );
}

interface PaperProps {
  draft: Draft;
  /** The section the question on the left is about. */
  current: string | null;
  busy: boolean;
  /** Their own words for a section, before Desk's. */
  original: (section: string) => Promise<Original>;
  onWrite: Say;
  /** Saves as they type, with nothing else held up. */
  onType: Say;
  /** Asks about this one on the left. */
  onAsk: (section: string) => void;
}

/** The document: what's written reads like a page, and what isn't takes a line each. */
export function Paper({ draft, current, busy, original, onWrite, onType, onAsk }: PaperProps) {
  /** Only one is open at a time. */
  const [editing, setEditing] = useState<string | null>(null);
  const gaps = gapsOf(draft);
  const needed = gaps.filter((each) => each.needed);
  const wait = draft.sections.filter(
    (each) => each.state === "empty" && !needed.some((one) => one.id === each.id),
  );
  const row = (each: DraftSection) => (
    <li key={each.id} id={`section-${each.id}`} className={each.id === current ? "asking" : ""}>
      <button
        type="button"
        aria-current={each.id === current ? "true" : undefined}
        onClick={() => {
          onAsk(each.id);
        }}
      >
        <b>{each.heading}</b>
        <span>{each.guide}</span>
      </button>
    </li>
  );
  return (
    <>
      {draft.sections
        .filter((each) => each.state !== "empty")
        .map((each) => (
          <Section
            key={each.id}
            section={each}
            current={each.id === current}
            editing={editing === each.id}
            busy={busy}
            original={() => original(each.id)}
            onEdit={(on) => {
              setEditing(on ? each.id : null);
            }}
            onWrite={onWrite}
            onType={onType}
          />
        ))}
      {[
        { id: "needed", name: "Needed", all: needed },
        { id: "wait", name: "Can wait", all: wait },
      ].map(
        ({ id, name, all }) =>
          all.length > 0 && (
            <section key={id} className={`draft-gaps ${id}`} aria-labelledby={`gaps-${id}`}>
              <h2 id={`gaps-${id}`}>{name}</h2>
              <ul>{all.map(row)}</ul>
            </section>
          ),
      )}
    </>
  );
}

function Section({
  section,
  current,
  editing,
  busy,
  original,
  onEdit,
  onWrite,
  onType,
}: {
  section: DraftSection;
  current: boolean;
  editing: boolean;
  busy: boolean;
  original: () => Promise<Original>;
  onEdit: (on: boolean) => void;
  onWrite: Say;
  onType: Say;
}) {
  const { id, heading, state, text, from, by, needed, was, changedBy } = section;
  const [comparing, setComparing] = useState(false);
  const open = isUnknown(section);
  const Icon = state === "to-check" || open ? CircleAlert : Check;
  const said = open
    ? "Not known yet"
    : state === "done" && was && by === "desk"
      ? was.reworded
        ? "Reworded by the desk"
        : id === "diagram"
          ? "As you drew it"
          : "Your words"
      : STATE[state];
  return (
    <article
      id={`section-${id}`}
      className={`draft-section ${open ? "unknown" : LOOK[state]}${current ? " asking" : ""}`}
      aria-labelledby={`draft-${id}`}
    >
      <header>
        <h2 id={`draft-${id}`}>{heading}</h2>
        <span className="draft-state">
          <Icon size={14} strokeWidth={2.25} aria-hidden="true" />
          {said}
        </span>
        {changedBy && !editing && <span className="draft-by">by {changedBy}</span>}
        {!editing && !current && (
          <span className="draft-tools">
            {state === "done" && was?.reworded && (
              <LinkButton
                aria-expanded={comparing}
                aria-label={`${comparing ? "Hide" : "See"} your words: ${heading}`}
                onClick={() => {
                  setComparing(!comparing);
                }}
              >
                {comparing ? "Hide your words" : "See your words"}
              </LinkButton>
            )}
            {state !== "in-document" && (
              <LinkButton
                className="draft-edit"
                aria-label={`Edit ${heading}`}
                onClick={() => {
                  onEdit(true);
                }}
              >
                Edit
              </LinkButton>
            )}
          </span>
        )}
      </header>
      {editing ? (
        <Editor
          section={section}
          busy={busy}
          onType={onType}
          onWrite={onWrite}
          onClose={() => {
            onEdit(false);
          }}
        />
      ) : (
        <>
          {comparing && text !== null ? (
            <Compare load={original} text={text} />
          ) : (
            <Markdown text={text ?? ""} drawn />
          )}
          {state === "to-check" && by === "desk" && from && (
            <p className="draft-from">
              <Quote size={13} strokeWidth={2} aria-hidden="true" />
              <span>From your words: “{from}”</span>
            </p>
          )}
          {state === "to-check" && !current && (
            <div className="draft-choices">
              <Button
                small
                variant="secondary"
                className="draft-right"
                disabled={busy}
                aria-label={`Looks right: ${heading}`}
                onClick={() => void onWrite(id, { right: true, was: text })}
              >
                <Check size={15} strokeWidth={2.5} aria-hidden="true" />
                Looks right
              </Button>
              {!needed && (
                <LinkButton
                  disabled={busy}
                  aria-label={`Not known yet: ${heading}`}
                  onClick={() => void onWrite(id, { notKnown: true, was: text })}
                >
                  Not known yet
                </LinkButton>
              )}
            </div>
          )}
        </>
      )}
    </article>
  );
}

/** They asked to edit it, so the keyboard goes there. */
const focus = (box: HTMLTextAreaElement | null) => box?.focus({ preventScroll: true });

/** One section's words, saved as they're typed. */
function Editor({
  section: { id, heading, text, changedBy },
  busy,
  onType,
  onWrite,
  onClose,
}: {
  section: DraftSection;
  busy: boolean;
  onType: Say;
  onWrite: Say;
  onClose: () => void;
}) {
  const [words, setWords] = useState(text ?? "");
  const saved = useSaved(id, text, words, onType);
  const done = async () => {
    const was = await saved.settled();
    if (await onWrite(id, { text: words.trim(), was })) onClose();
  };
  return (
    <>
      <Textarea
        aria-label={heading}
        ref={focus}
        rows={6}
        maxLength={60_000}
        value={words}
        onChange={(event) => {
          setWords(event.target.value);
        }}
      />
      {saved.moved ? (
        <div className="draft-moved">
          <Notice tone="warn">
            {changedBy ?? "Someone"} changed this section while you were writing. It says this now:
          </Notice>
          <Markdown text={text ?? "Nothing"} />
          <div className="draft-choices">
            <Button small variant="secondary" onClick={saved.keepMine}>
              Keep writing mine
            </Button>
            <LinkButton onClick={onClose}>Use theirs</LinkButton>
          </div>
        </div>
      ) : (
        <div className="draft-choices">
          <Button small disabled={busy || !words.trim()} onClick={() => void done()}>
            Done
          </Button>
        </div>
      )}
    </>
  );
}

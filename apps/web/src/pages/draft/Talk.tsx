import { AssistantMark, Button, ErrorNotice, Input, LinkButton, Notice } from "@arch-desk/ui";
import { ArrowUp, FileText, FileUp, Paperclip } from "lucide-react";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { type Draft, templateUrl } from "../../api";
import { count } from "../../design-words";
import { gapsOf, leavesOpen, list } from "./words";

const TEMPLATE: Record<string, string> = {
  "privacy-assessment": "privacy assessment",
  "exception-request": "architecture exception request",
};

interface TalkProps {
  draft: Draft;
  busy: boolean;
  error: string | null;
  /** There's nothing in it yet. */
  blank: boolean;
  onSay: (said: string) => Promise<boolean>;
  onFiles: (files: readonly File[]) => void;
  /** Adds a document that goes with the design. */
  onSupport: (files: readonly File[]) => void;
  onRewrite: () => void;
  onName: (name: string) => void;
  /** Shows a section on the right. */
  onShow: (section: string) => void;
  /** The question they're on, or null when nothing's left to ask. */
  children: ReactNode;
}

/** The conversation: what Desk asks, what they say, and which sections came of it. */
export function Talk(props: TalkProps) {
  const {
    draft,
    busy,
    error,
    blank,
    onSay,
    onFiles,
    onSupport,
    onRewrite,
    onName,
    onShow,
    children,
  } = props;
  const [saying, setSaying] = useState<string | null>(null);
  /** They'd rather answer questions than start with notes. */
  const [asked, setAsked] = useState(false);
  const [adding, setAdding] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const { turns, sections, asking, found, resolve } = draft;
  const last = turns.at(-1);
  const working = saying !== null || last?.status === "waiting";
  /** A change to one finding shows where the finding is. */
  const here = saying !== null || !last?.finding;
  const heading = (section: string) => sections.find((each) => each.id === section)?.heading ?? "";
  const shut = busy || working || found.length > 0;
  const seen = `${String(turns.length)} ${String(last?.status)} ${saying ?? ""}`;
  useEffect(() => {
    const box = end.current?.parentElement;
    if (box) box.scrollTop = box.scrollHeight;
  }, [seen]);

  const say = async (said: string) => {
    setSaying(said);
    const worked = await onSay(said);
    setSaying(null);
    if (worked) setAdding(false);
    return worked;
  };
  // It stays while their notes are on the way, so they come back if they don't go.
  const start = blank && !asked;
  /** These come first, and they're on the right. */
  const first =
    found.length > 0 ||
    resolve.some((each) => ["open", "suggested", "asked"].includes(each.is)) ||
    !!draft.returned?.changes.some((each) => each.clash && !each.use);
  const check = sections.filter((each) => each.state === "to-check");
  const gaps = gapsOf(draft).length;
  const unsure = sections.filter((each) => leavesOpen(each));
  return (
    <section className="draft-talk" aria-label="Draft it with the desk">
      <div className="draft-said" aria-live="polite">
        {!start && (
          <Bubble>
            <Opening draft={draft} />
          </Bubble>
        )}
        {turns
          // Writing it into the template is said above, unless it didn't work.
          .filter((turn) => !turn.finding && (!turn.rewrites || turn.status === "failed"))
          .map((turn) => (
            <div key={turn.id} className="draft-turn">
              {turn.said && <p className="draft-mine">{turn.said}</p>}
              {turn.status === "done" && (
                <Bubble>
                  {turn.reply && <p>{turn.reply}</p>}
                  {(turn.wrote.length > 0 || !(turn.reply ?? turn.ask)) && (
                    <p>
                      {turn.wrote.length ? (
                        <>
                          I've written <b>{list(turn.wrote.map(heading))}</b>. Check{" "}
                          {turn.wrote.length === 1 ? "it" : "them"} on the right.
                        </>
                      ) : (
                        "I couldn't turn that into words for the design. Tell me a bit more, or choose Edit beside a section on the right."
                      )}
                    </p>
                  )}
                  {turn === last && turn.ask && !gaps && <p className="draft-ask">{turn.ask}</p>}
                </Bubble>
              )}
              {turn.status === "failed" && <Notice tone="warn">{turn.problem}</Notice>}
            </div>
          ))}
        {saying !== null && last?.said !== saying && <p className="draft-mine">{saying}</p>}
        {working && here && (
          <p className="draft-working" role="status">
            <AssistantMark size={18} working={draft.writingHelp || !!last?.rewrites} />{" "}
            {last?.progress && saying === null ? (
              <Reading {...last.progress} />
            ) : draft.writingHelp || last?.rewrites ? (
              "Writing it up…"
            ) : (
              "Putting it in…"
            )}
          </p>
        )}
        {draft.canRewrite && saying === null && (
          <Button variant="secondary" className="draft-restyle" disabled={busy} onClick={onRewrite}>
            {last?.rewrites ? "Try again" : "Write it into the template"}
          </Button>
        )}
        {start ? (
          <div className="draft-start">
            <h2>Start with what you've got</h2>
            <p>
              {draft.writingHelp
                ? "The desk fills in every section it can, then asks about what's missing, one question at a time."
                : "Your words go in the summary. Then it's one short question at a time, with answers to tap."}
            </p>
            <Notes
              big
              shut={shut}
              onSay={say}
              onFiles={onFiles}
              says="Paste your notes, drop in a file, or describe it in a sentence or two"
            />
            <LinkButton
              onClick={() => {
                setAsked(true);
              }}
            >
              Skip to the questions
            </LinkButton>
          </div>
        ) : working || first ? null : gaps > 0 || children ? (
          children
        ) : check.length > 0 ? (
          <div className="next-up">
            <h2>
              {check.length === 1 ? "One section to check" : `${String(check.length)} to check`}
            </h2>
            <p>Read each one, then say it looks right.</p>
            <ul className="next-check">
              {check.map((each) => (
                <li key={each.id}>
                  <LinkButton
                    onClick={() => {
                      onShow(each.id);
                    }}
                  >
                    {each.heading}
                  </LinkButton>
                </li>
              ))}
            </ul>
          </div>
        ) : !draft.name && draft.sharing.mine ? (
          <LastName busy={busy} onName={onName} />
        ) : (
          draft.ready && (
            <div className="next-up ready">
              <h2>Ready to submit</h2>
              <p>
                Read it through once more on the right.{" "}
                {draft.sharing.mine
                  ? `Then submit it, and ${draft.team.architect ?? "your reviewer"} gets it next.`
                  : `${draft.sharing.by.name} submits it.`}
              </p>
              {unsure.length > 0 && (
                <div className="next-also">
                  <h3>Still says something isn't confirmed</h3>
                  <p>You can submit it, but your reviewer is likely to ask.</p>
                  <ul>
                    {unsure.map((each) => (
                      <li key={each.id}>
                        <LinkButton
                          onClick={() => {
                            onShow(each.id);
                          }}
                        >
                          {each.heading}
                        </LinkButton>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {draft.also.length > 0 && (
                <WorthAdding also={draft.also} shut={shut} onSupport={onSupport} />
              )}
            </div>
          )
        )}
        <div ref={end} />
      </div>
      {/* The question shows its own. */}
      {error && (start || first || !gaps) && <ErrorNotice>{error}</ErrorNotice>}
      {draft.writingHelp && !start && !first && (
        <>
          {adding || !gaps ? (
            <Notes shut={shut} onSay={say} says="Tell the desk what to add, or paste more notes" />
          ) : (
            <LinkButton
              className="draft-more-notes"
              disabled={shut}
              onClick={() => {
                setAdding(true);
              }}
            >
              Paste more notes
            </LinkButton>
          )}
        </>
      )}
      <p className="draft-foot">
        {draft.writingHelp
          ? "The desk only writes what you tell it. You check every section."
          : asking.says && !/model/i.test(asking.says)
            ? asking.says
            : "AI writing isn't connected here. What you type is what goes in."}
      </p>
    </section>
  );
}

/** Notes about the whole design, or a file that has it. */
function Notes({
  big = false,
  shut,
  says,
  onSay,
  onFiles,
}: {
  big?: boolean;
  shut: boolean;
  says: string;
  onSay: (said: string) => Promise<boolean>;
  onFiles?: (files: readonly File[]) => void;
}) {
  const id = useId();
  const [text, setText] = useState("");
  const [over, setOver] = useState(false);
  const go = async () => {
    const said = text.trim();
    if (!said || shut) return;
    setText("");
    // A message that didn't go comes back, so nothing they typed is lost.
    if (!(await onSay(said))) setText(said);
  };
  return (
    // Dropping is a shortcut. The keyboard has the file button inside.
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <form
      className={`draft-form${big ? " big" : ""}${over ? " over" : ""}`}
      onSubmit={(event) => {
        event.preventDefault();
        void go();
      }}
      onDragOver={(event) => {
        if (!onFiles) return;
        event.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => {
        setOver(false);
      }}
      onDrop={(event) => {
        if (!onFiles) return;
        event.preventDefault();
        setOver(false);
        const files = [...event.dataTransfer.files];
        if (files.length && !shut) onFiles(files);
      }}
    >
      <textarea
        aria-label="Your notes"
        rows={big ? 7 : 1}
        maxLength={4000}
        placeholder={says}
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
      {onFiles && (
        <label htmlFor={id} className="draft-file">
          <FileUp size={16} strokeWidth={1.75} aria-hidden="true" />
          Choose a file
          <small>PDF, Word or Markdown</small>
          <input
            id={id}
            type="file"
            className="visually-hidden"
            accept=".pdf,.docx,.md,.markdown,.txt"
            disabled={shut}
            onChange={(event) => {
              const files = [...(event.target.files ?? [])];
              if (files.length) onFiles(files);
              event.target.value = "";
            }}
          />
        </label>
      )}
      <Button type="submit" aria-label="Send" className="ask-send" disabled={shut || !text.trim()}>
        <ArrowUp size={19} strokeWidth={2} aria-hidden="true" />
      </Button>
    </form>
  );
}

/** Where the draft came from, and what to do about it. */
function Opening({ draft }: { draft: Draft }) {
  const { sections, files, found, returned, design, resolve, reused, turns } = draft;
  const last = turns.at(-1);
  const has = sections.filter((each) => each.state === "in-document").length;
  const gaps = gapsOf(draft).length;
  if (returned && design) {
    return returned.changes.length ? (
      <>
        <p>
          This is your copy of {design.id}, version {returned.from}. I've put your changes into the
          next version.
        </p>
        <p>
          Check them on the right, then submit it. All the AI reviewers read it again.
          {resolve.length > 0 && " The findings from last time are below them."}
        </p>
      </>
    ) : (
      <p>
        This is your copy of {design.id}, version {returned.from}, and there's nothing new in it. If
        you changed it, check you uploaded the right file.
      </p>
    );
  }
  const open = resolve.filter((each) => each.is !== "done").length;
  if (resolve.length > 0 && !open) {
    return (
      <p>Every finding is answered in your design. Read it through on the right, then submit it.</p>
    );
  }
  if (resolve.length > 0) {
    return (
      <>
        <p>
          {open === 1
            ? "There's 1 finding to resolve"
            : `There are ${String(open)} findings to resolve`}
          , most serious first. Open one on the right and I'll write the change into your design.
        </p>
        <p>Each one says what the standard wants and who to check with.</p>
      </>
    );
  }
  if (reused) {
    return (
      <p>
        I've put the signed words of {reused.name} in as a start. Give this one a name, then change
        what's different on the right.
      </p>
    );
  }
  if (last?.rewrites && last.status === "waiting") {
    return (
      <>
        <p>
          I'm writing {files.length ? list(files) : "your document"} into the solution design
          template. Your own file isn't changed.
        </p>
        <p>You can leave this page. It carries on, and you'll find it on Home.</p>
      </>
    );
  }
  if (draft.rewrite || files.length > 0 || has > 0) {
    return (
      <>
        <p>
          {draft.rewrite
            ? `Your document is in the solution design template now${files.length ? ", and your own file stays attached as the original" : ""}.`
            : `I checked ${files.length ? list(files) : "your document"} against the template.`}
        </p>
        <p>
          {found.length > 0
            ? "I found something to sort out first, on the right. Nothing goes to the AI until you do."
            : gaps
              ? `${count(gaps, "section")} still ${gaps === 1 ? "needs" : "need"} an answer. I'll ask about ${gaps === 1 ? "it" : "them one at a time"}.`
              : "It has every section."}
        </p>
      </>
    );
  }
  return (
    <p>
      One question at a time. Short answers are fine, and so is "not known yet". It fills in on the
      right as you go.
    </p>
  );
}

/** How far through a document it is. A long one takes a few minutes. */
const Reading = ({ done, of }: { done: number; of: number }) => (
  <span className="draft-reading">
    Part {Math.min(done + 1, of)} of {of}
    <progress max={of} value={done} aria-label="How much is written" />
  </span>
);

const Bubble = ({ children }: { children: ReactNode }) => (
  <div className="draft-desk">
    <AssistantMark size={22} />
    <div>{children}</div>
  </div>
);

/** The one thing left when every section is done: what it's called. */
function LastName({ busy, onName }: { busy: boolean; onName: (name: string) => void }) {
  const [name, setName] = useState("");
  const id = useId();
  return (
    <form
      className="next-up"
      onSubmit={(event) => {
        event.preventDefault();
        if (name.trim()) onName(name.trim());
      }}
    >
      <h2>
        <small>Last thing</small>
        <label htmlFor={id}>What's this solution called?</label>
      </h2>
      <p className="next-hint">A short name people will know it by.</p>
      <Input
        id={id}
        maxLength={300}
        placeholder="Such as: Claims photo store"
        value={name}
        onChange={(event) => {
          setName(event.target.value);
        }}
      />
      <div className="draft-choices">
        <Button small type="submit" disabled={busy || !name.trim()}>
          Save the name
        </Button>
      </div>
    </form>
  );
}

/** Documents a reviewer is likely to ask for. It never stops the design going in without them. */
function WorthAdding({
  also,
  shut,
  onSupport,
}: {
  also: Draft["also"];
  shut: boolean;
  onSupport: TalkProps["onSupport"];
}) {
  const title = useId();
  return (
    <section className="next-also" aria-labelledby={title}>
      <h3 id={title}>Worth adding first</h3>
      <ul>
        {also.map(({ template, why }) => (
          <li key={template}>
            <FileText size={16} strokeWidth={1.75} aria-hidden="true" />
            <span>
              {why}{" "}
              <a href={templateUrl(template, "word")} download>
                Get the {TEMPLATE[template]} template
              </a>
            </span>
          </li>
        ))}
      </ul>
      <label className="pictures-add">
        <Paperclip size={16} strokeWidth={1.75} aria-hidden="true" />
        Add a finished one
        <input
          type="file"
          multiple
          className="visually-hidden"
          accept=".pdf,.docx,.md,.txt"
          disabled={shut}
          onChange={(event) => {
            const files = [...(event.target.files ?? [])];
            if (files.length) onSupport(files);
            event.target.value = "";
          }}
        />
      </label>
      <p>You can submit without them.</p>
    </section>
  );
}

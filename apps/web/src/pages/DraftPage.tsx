import {
  AssistantMark,
  Button,
  ButtonLink,
  Dialog,
  ErrorNotice,
  IconButton,
  LinkButton,
  Loading,
  Notice,
  Select,
  Textarea,
} from "@arch-desk/ui";
import {
  ArrowUp,
  Check,
  CircleAlert,
  CopyCheck,
  Download,
  Eye,
  FileText,
  Quote,
  ShieldAlert,
  Trash2,
  UserPlus,
} from "lucide-react";
import { type ReactNode, useCallback, useEffect, useId, useRef, useState } from "react";
import {
  type Draft,
  type DraftSection,
  draftUrl,
  problem,
  type Original,
  type Received,
  templateUrl,
} from "../api";
import { Sent } from "../components/Sent";
import type { PageProps } from "../menu";
import { href } from "../route";
import { useChange, useLoaded } from "../use-loaded";
import { usePoll } from "../use-poll";
import { Compare } from "./draft/Compare";
import { Pictures } from "./draft/Pictures";
import { PrivateCheck } from "./draft/PrivateCheck";
import { Share } from "./draft/Share";
import { StartFrom } from "./draft/StartFrom";
import { ResolveList } from "./draft/ResolveList";
import { WhatChanged } from "./draft/WhatChanged";
import { WhatYouChanged } from "./draft/WhatYouChanged";
import { Markdown } from "./design/Markdown";
import { count } from "../design-words";
import "./design/design.css";
import "./DraftPage.css";

/** How often it looks while Desk is writing. */
const POLL_MS = 1000;
/** And while someone else could be working on it too. */
const SHARED_MS = 3000;
const TEMPLATE: Record<string, string> = {
  "privacy-assessment": "privacy assessment",
  "exception-request": "architecture exception request",
};

/** #/requester/draft starts one, and #/requester/draft/<id> is one that's on the go. */
export function DraftPage(props: PageProps) {
  const id = props.path[1];
  return id ? <Open key={id} {...props} id={id} /> : <Start {...props} />;
}

function Start({ api }: PageProps) {
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    api.drafts.start({}).then(
      (draft) => {
        if (live) window.location.replace(href("requester", "draft", draft.id));
      },
      (caught: unknown) => {
        if (live) setError(problem(caught));
      },
    );
    return () => {
      live = false;
    };
  }, [api]);
  return error ? <ErrorNotice>{error}</ErrorNotice> : <Loading>Opening a new draft…</Loading>;
}

function Open({ api, me, id, onAsk }: PageProps & { id: string }) {
  const { drafts } = api;
  const load = useCallback(() => drafts.open(id), [drafts, id]);
  const { data: draft, error, set, reload } = useLoaded(load);
  const change = useChange();
  const [sent, setSent] = useState<Received | null>(null);
  const [leaving, setLeaving] = useState(false);
  /** When the draft they're about to submit was last changed, while they're being asked. */
  const [sending, setSending] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const checking = draft?.check?.status === "waiting";
  const writing = checking || draft?.turns.at(-1)?.status === "waiting";
  const shared = !!draft?.sharing.with.length;
  usePoll(reload, (writing || shared) && !sent && !change.busy, writing ? POLL_MS : SHARED_MS);
  /** Runs one change, and shows the draft it answers with. */
  const run = (work: () => Promise<Draft>) =>
    change.run(async () => {
      set(await work());
    });

  if (error) return <ErrorNotice>{error}</ErrorNotice>;
  if (!draft) return <Loading>Opening your draft…</Loading>;
  const { sections } = draft;
  const { mine } = draft.sharing;
  /** Marked "not known yet" or never answered: a high one holds up the signature, not the sending. */
  const holds = draft.resolve.filter((each) => each.level === "high" && each.is !== "done").length;
  /** It came as a document, so what it doesn't say comes first. A chat asks for each part itself. */
  const fromFile = draft.files.length > 0 || !!draft.rewrite || sections.some(isInFile);
  const onWrite: Say = async (section, what) => {
    const was = sections.find((each) => each.id === section)?.text ?? null;
    const worked = await run(() => drafts.write(id, section, shared ? { ...what, was } : what));
    // Someone may have got there first, so show what they wrote.
    if (!worked && shared) await reload().catch(() => undefined);
    return worked;
  };
  const blank =
    !draft.design &&
    !draft.files.length &&
    !draft.turns.length &&
    sections.every((each) => each.state === "empty");
  const started = sections.some((each) => each.state !== "empty" && each.state !== "to-check");
  const good = sections.filter((each) => ["done", "in-document"].includes(each.state)).length;
  return (
    <div className="draft">
      <header className="draft-head">
        <div className="draft-title">
          <Name key={draft.name} draft={draft} onSave={(name) => void run(() => save({ name }))} />
          <p>
            {draft.design ? `The next version of ${draft.design.id}` : "Solution design, draft"}
            {me.teams.length > 1 && !draft.design && mine ? (
              <>
                {" for "}
                <Select
                  aria-label="Project team"
                  value={draft.team.id}
                  onChange={(event) => {
                    const team = event.target.value;
                    void run(() => save({ team }));
                  }}
                >
                  {me.teams.map((each) => (
                    <option key={each.id} value={each.id}>
                      {each.name}
                    </option>
                  ))}
                </Select>
              </>
            ) : (
              ` for ${draft.team.name}`
            )}
            {!mine
              ? `. Shared by ${draft.sharing.by.name}, who submits it.`
              : shared && `. Shared with ${list(draft.sharing.with.map((each) => each.name))}.`}
          </p>
        </div>
        <div className="draft-actions">
          <ButtonLink variant="secondary" href={draftUrl(id, "markdown")} download>
            <Download size={15} strokeWidth={1.75} aria-hidden="true" />
            Markdown
          </ButtonLink>
          <ButtonLink variant="secondary" href={draftUrl(id, "word")} download>
            <Download size={15} strokeWidth={1.75} aria-hidden="true" />
            Word
          </ButtonLink>
          {mine && (
            <>
              <Button
                variant="secondary"
                onClick={() => {
                  setSharing(true);
                }}
              >
                <UserPlus size={15} strokeWidth={1.75} aria-hidden="true" />
                Share
              </Button>
              <IconButton
                label="Delete this draft"
                onClick={() => {
                  setLeaving(true);
                }}
              >
                <Trash2 size={17} strokeWidth={1.75} aria-hidden="true" />
              </IconButton>
              <Button
                variant="secondary"
                disabled={
                  !draft.asking.open || !started || draft.found.length > 0 || change.busy || writing
                }
                title="See what the reviewers are likely to raise. Only you see it."
                onClick={() => void run(() => drafts.check(id))}
              >
                <Eye size={15} strokeWidth={1.75} aria-hidden="true" />
                {checking ? "Checking…" : "Private check"}
              </Button>
              <Button
                disabled={!draft.ready || change.busy || writing}
                aria-describedby="draft-left"
                onClick={() => {
                  setSending(draft.updatedAt);
                }}
              >
                Submit for review
              </Button>
            </>
          )}
        </div>
      </header>
      <div className="draft-both">
        <Talk
          draft={draft}
          busy={change.busy}
          error={change.error}
          onSay={(said) => run(() => drafts.ask(id, said))}
          onRewrite={() => void run(() => drafts.rewrite(id))}
        />
        <section className="draft-page" aria-label="Your solution design">
          {draft.ready && holds > 0 && (
            <p className="draft-holds">
              You can submit it now, but {count(holds, "high finding")} still{" "}
              {holds === 1 ? "stands" : "stand"}. {draft.team.architect ?? "The named architect"}{" "}
              can't sign until {holds === 1 ? "it's" : "they're"} fixed or accepted.
            </p>
          )}
          <Progress sections={sections} good={good} draft={draft} />
          <div className="draft-paper">
            {draft.found.length > 0 && (
              <FoundCard
                draft={draft}
                busy={change.busy}
                onSettle={(ids, how) => void run(() => drafts.settle(id, ids, how))}
              />
            )}
            {draft.returned && (
              <WhatYouChanged
                returned={draft.returned}
                busy={change.busy || writing}
                onPick={(heading, use) => void run(() => drafts.choose(id, heading, use))}
              />
            )}
            {draft.check && draft.found.length === 0 && (
              <PrivateCheck
                check={draft.check}
                busy={change.busy || writing}
                onAgain={() => void run(() => drafts.check(id))}
              />
            )}
            {draft.resolve.length > 0 && draft.found.length === 0 && (
              <ResolveList
                draft={draft}
                drafts={drafts}
                busy={change.busy || writing}
                run={run}
                onAsk={onAsk}
              />
            )}
            {blank && (
              <StartFrom
                list={api.designs.list}
                busy={change.busy}
                onPick={(design) => void run(() => drafts.reuse(id, design))}
              />
            )}
            {draft.reused && (
              <p className="draft-also">
                <CopyCheck size={16} strokeWidth={1.75} aria-hidden="true" />
                <span>
                  Started from{" "}
                  <a href={href("requests", draft.reused.id, String(draft.reused.version))}>
                    {draft.reused.name}
                  </a>
                  , signed version {draft.reused.version}. Change what's different here, then say
                  each section is right.
                </span>
              </p>
            )}
            {fromFile && draft.found.length === 0 && (
              <ToFill
                draft={draft}
                drafts={drafts}
                busy={change.busy || writing}
                onWrite={onWrite}
                onRest={() =>
                  void run(async () => {
                    let now = draft;
                    for (const each of sections) {
                      if (each.state === "empty" && !each.needed) {
                        now = await drafts.write(id, each.id, { notKnown: true, was: null });
                      }
                    }
                    return now;
                  })
                }
                onSubmit={() => {
                  setSending(draft.updatedAt);
                }}
              />
            )}
            {draft.rewrite && (
              <WhatChanged
                draft={draft}
                drafts={drafts}
                busy={change.busy || writing}
                onPutBack={(left, section) => run(() => drafts.putBack(id, left, section))}
              />
            )}
            <Pictures
              draft={draft}
              pictures={api.pictures}
              drafts={drafts}
              onDraft={set}
              onUsed={() => void run(() => drafts.open(id))}
            />
            <Sections
              draft={draft}
              drafts={drafts}
              gapsAbove={fromFile}
              busy={change.busy || writing}
              onWrite={onWrite}
            />
            {draft.also.map((each) => (
              <p key={each.template} className="draft-also">
                <FileText size={16} strokeWidth={1.75} aria-hidden="true" />
                <span>
                  {each.why}{" "}
                  <a href={templateUrl(each.template, "word")} download>
                    Get the {TEMPLATE[each.template]} template
                  </a>
                </span>
              </p>
            ))}
          </div>
        </section>
      </div>
      {leaving && (
        <Dialog
          title="Delete this draft?"
          onClose={() => {
            setLeaving(false);
          }}
          actions={
            <>
              <Button
                disabled={change.busy}
                onClick={() => {
                  void change.run(async () => {
                    await drafts.remove(id);
                    window.location.assign(href("requester"));
                  });
                }}
              >
                Delete it
              </Button>
              <Button
                variant="secondary"
                onClick={() => {
                  setLeaving(false);
                }}
              >
                Keep it
              </Button>
            </>
          }
        >
          <p>
            What's written here and the files uploaded to it go for good
            {shared && ", for everyone it's shared with too"}.
          </p>
        </Dialog>
      )}
      {sharing && (
        <Share
          sharing={draft.sharing}
          team={draft.team.name}
          busy={change.busy}
          error={change.error}
          onShare={(person, on) => void run(() => drafts.share(id, person, on))}
          onClose={() => {
            setSharing(false);
          }}
        />
      )}
      {sending && !sent && (
        <Confirm
          draft={draft}
          busy={change.busy}
          error={change.error}
          onClose={() => {
            setSending(null);
            change.setError(null);
          }}
          onAi={(aiSystem) =>
            void run(async () => {
              const now = await save({ aiSystem });
              // Still the draft they read, unless someone else changed the words meanwhile.
              const same = JSON.stringify(now.sections) === JSON.stringify(sections);
              if (same) setSending(now.updatedAt);
              return now;
            })
          }
          onSend={() => {
            void change.run(async () => {
              setSent(await drafts.send(id, sending));
            });
          }}
        />
      )}
      {sent && (
        <Sent
          api={api.review}
          received={sent}
          name={draft.name || "Untitled solution"}
          notKnown={sections.filter(isUnknown).length}
          architect={draft.team.architect}
          onClose={() => {
            window.location.assign(href("requests", sent.id));
          }}
        />
      )}
    </div>
  );

  function save(to: { name?: string; team?: string; aiSystem?: boolean }) {
    if (!draft) throw new Error("It isn't open yet");
    return drafts.details(id, {
      name: draft.name || "Untitled solution",
      team: draft.team.id,
      aiSystem: draft.aiSystem,
      ...to,
    });
  }
}

/** Nothing goes in until they've said it's right. That's kept with the design. */
function Confirm({
  draft: { name, rewrite, sections, aiSystem, design },
  busy,
  error,
  onClose,
  onAi,
  onSend,
}: {
  draft: Draft;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onAi: (aiSystem: boolean) => void;
  onSend: () => void;
}) {
  const id = useId();
  const [correct, setCorrect] = useState(false);
  const look = rewrite?.left.filter((each) => each.look).length ?? 0;
  const unknown = sections.filter(isUnknown).length;
  return (
    <Dialog
      title={`Submit ${name}?`}
      onClose={onClose}
      actions={
        <>
          <Button disabled={busy || !correct} onClick={onSend}>
            {busy ? "Submitting…" : "Submit for review"}
          </Button>
          <Button variant="secondary" onClick={onClose}>
            Keep checking
          </Button>
        </>
      }
    >
      <p>
        {rewrite
          ? "This version is the official design from here. Your own file stays attached as the original."
          : "This is the version the AI reviewers read."}
      </p>
      {look > 0 && (
        <Notice tone="warn">
          {count(look, "part")} of your document {look === 1 ? "isn't" : "aren't"} in it, and nobody
          chose to leave {look === 1 ? "it" : "them"} out. See "Left out".
        </Notice>
      )}
      {unknown > 0 && (
        <Notice>
          {count(unknown, "section")} {unknown === 1 ? "says" : "say"} "Not known yet". The AI
          reviewers will see that.
        </Notice>
      )}
      {!design && (
        <label className="draft-ai">
          <input
            type="checkbox"
            checked={aiSystem}
            disabled={busy}
            onChange={(event) => {
              onAi(event.target.checked);
            }}
          />
          <span>
            This solution uses AI
            <small>Change this if it's wrong. The AI reviewers see it with your design.</small>
          </span>
        </label>
      )}
      <label className="draft-correct" htmlFor={id}>
        <input
          type="checkbox"
          id={id}
          data-autofocus
          checked={correct}
          onChange={(event) => {
            setCorrect(event.target.checked);
          }}
        />
        <span>
          I've read this and it's correct
          <small>Your name and the time go in the audit log with this version.</small>
        </span>
      </label>
      {error && <ErrorNotice>{error}</ErrorNotice>}
    </Dialog>
  );
}

/** The design's name, typed where it shows. */
function Name({ draft, onSave }: { draft: Draft; onSave: (name: string) => void }) {
  const [name, setName] = useState(draft.name);
  if (draft.design) return <h1>{draft.name}</h1>;
  const done = () => {
    if (name.trim() && name.trim() !== draft.name) onSave(name.trim());
  };
  return (
    <h1>
      <input
        aria-label="Name of the solution"
        placeholder="Name your solution"
        maxLength={300}
        value={name}
        onChange={(event) => {
          setName(event.target.value);
        }}
        onBlur={done}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
        }}
      />
    </h1>
  );
}

/** They've said nobody knows it yet. It can go in, and the architect sees it. */
const isUnknown = (section: DraftSection) => section.text?.startsWith("Not known yet.") ?? false;

const LOOK = {
  "in-document": "in-document",
  "to-check": "to-check",
  done: "done",
  empty: "blank",
} as const;

/** How far along it is, and what's left before it can go. */
function Progress({
  sections,
  good,
  draft,
}: {
  sections: readonly DraftSection[];
  good: number;
  draft: Draft;
}) {
  const check = sections.filter((each) => each.state === "to-check").length;
  const empty = sections.filter(
    // The next version only owes what a review needs. The rest can go in if they have it.
    (each) => each.state === "empty" && (each.needed || !draft.design),
  ).length;
  const unknown = sections.filter(isUnknown).length;
  const toResolve = draft.resolve.filter((each) =>
    ["open", "suggested", "asked"].includes(each.is),
  );
  const pick = draft.returned?.changes.filter((each) => each.clash && !each.use).length ?? 0;
  const left = [
    pick > 0 && `${count(pick, "section")} to pick`,
    toResolve.length > 0 && `${count(toResolve.length, "finding")} to resolve`,
    draft.found.length > 0 && `${count(draft.found.length, "thing")} to sort out`,
    check > 0 && `${String(check)} to check`,
    empty > 0 && `${String(empty)} to write`,
    !draft.name && "a name to give it",
  ].filter((each) => typeof each === "string");
  return (
    <div className="draft-progress">
      <span className="draft-bar" aria-hidden="true">
        {sections.map((each) => (
          <i key={each.id} className={isUnknown(each) ? "unknown" : LOOK[each.state]} />
        ))}
      </span>
      <p id="draft-left" role="status">
        {left.length ? (
          <>
            <b>
              {good} of {draft.design ? good + check + empty : sections.length} sections ready
            </b>
            , {new Intl.ListFormat("en-AU").format(left)}
          </>
        ) : (
          <b>
            {unknown
              ? `Ready to submit. ${count(unknown, "section")} not known yet.`
              : "Everything's ready. Submit it when you are."}
          </b>
        )}
      </p>
    </div>
  );
}

const list = (names: readonly string[]) => new Intl.ListFormat("en-AU").format(names);

/** The conversation: what Desk asks, what they say, and which sections came of it. */
function Talk({
  draft,
  busy,
  error,
  onSay,
  onRewrite,
}: {
  draft: Draft;
  busy: boolean;
  error: string | null;
  onSay: (said: string) => Promise<boolean>;
  onRewrite: () => void;
}) {
  const id = useId();
  const [text, setText] = useState("");
  const [saying, setSaying] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const { turns, sections, files, asking, found } = draft;
  const last = turns.at(-1);
  const working = saying !== null || last?.status === "waiting";
  /** A change to one finding shows where the finding is. */
  const here = saying !== null || !last?.finding;
  const heading = (section: string) => sections.find((each) => each.id === section)?.heading ?? "";
  const shut = !asking.open || found.length > 0;
  const seen = `${String(turns.length)} ${String(last?.status)} ${saying ?? ""}`;
  useEffect(() => {
    const box = end.current?.parentElement;
    if (box) box.scrollTop = box.scrollHeight;
  }, [seen]);

  async function say(said: string) {
    if (!said.trim() || busy || working || shut) return;
    setSaying(said.trim());
    setText("");
    // A message that didn't go comes back, so nothing they typed is lost.
    if (!(await onSay(said.trim()))) setText(said);
    setSaying(null);
  }
  const has = sections.filter((each) => each.state === "in-document").length;
  const check = sections.some((each) => each.state === "to-check");
  const empty = sections.filter((each) => each.state === "empty").length;
  return (
    <section className="draft-talk" aria-label="Draft it with Desk">
      <div className="draft-said" aria-live="polite">
        <Bubble>
          {draft.returned && draft.design && !draft.returned.changes.length ? (
            <p>
              This is your copy of {draft.design.id}, version {draft.returned.from}, and there's
              nothing new in it. If you changed it, check you uploaded the right file.
            </p>
          ) : draft.returned && draft.design ? (
            <>
              <p>
                This is your copy of {draft.design.id}, version {draft.returned.from}. I've put your
                changes into the next version.
              </p>
              <p>
                Check them on the right, then submit it. All the AI reviewers read it again.
                {draft.resolve.length > 0 && " The findings from last time are below them."}
              </p>
            </>
          ) : draft.resolve.length > 0 ? (
            <>
              <p>
                {draft.resolve.length === 1
                  ? "There's 1 finding to resolve"
                  : `There are ${String(draft.resolve.length)} findings to resolve`}
                , most serious first. Open one on the right and I'll write the change into your
                design.
              </p>
              <p>Each one says what the standard wants and who to check with.</p>
            </>
          ) : draft.reused ? (
            <p>
              I've put the signed words of {draft.reused.name} in as a start. Give this one a name,
              then tell me what's different about it, or change it on the right.
            </p>
          ) : draft.rewrite ? (
            <>
              <p>
                Your document is in the solution design template now
                {files.length > 0 && ", and your own file stays attached as the original"}.
              </p>
              <p>
                {empty
                  ? `${count(empty, "section")} had nothing in your document. Fill ${empty === 1 ? "it" : "them"} in on the right, or tell me here.`
                  : "It has every section. Read it through on the right, then submit it."}
              </p>
            </>
          ) : last?.rewrites && last.status === "waiting" ? (
            <>
              <p>
                I'm writing {files.length ? list(files) : "your document"} into the solution design
                template. Your own file isn't changed.
              </p>
              <p>You can leave this page. It carries on, and you'll find it on Home.</p>
            </>
          ) : files.length > 0 || has > 0 ? (
            <>
              <p>
                I checked {files.length ? list(files) : "your document"} against the template.{" "}
                {has === sections.length
                  ? "It has every section."
                  : `It has ${String(has)} of the ${String(sections.length)} sections.`}
              </p>
              {found.length > 0 ? (
                <p>
                  I also found something to sort out. Do that first, on the right. Nothing goes to
                  the AI until you do.
                </p>
              ) : (
                has < sections.length && (
                  <p>Only the gaps need you. Check them on the right, or tell me here.</p>
                )
              )}
            </>
          ) : (
            <>
              <p>
                Tell me about your solution and I'll write it up as we go. Rough notes are fine, and
                so is "not known yet".
              </p>
              {!turns.length && <p className="draft-ask">{draft.next}</p>}
            </>
          )}
        </Bubble>
        {turns
          // Writing it into the template is said above, unless it didn't work.
          .filter((turn) => !turn.finding && (!turn.rewrites || turn.status === "failed"))
          .map((turn, i, turns) => (
            <div key={turn.id} className="draft-turn">
              {turn.said && <p className="draft-mine">{turn.said}</p>}
              {turn.status === "done" && (
                <Bubble>
                  <p>
                    {turn.wrote.length ? (
                      <>
                        I've written <b>{list(turn.wrote.map(heading))}</b>.
                      </>
                    ) : (
                      "I didn't find anything to add from that."
                    )}
                  </p>
                  {turn.ask && <p className="draft-ask">{turn.ask}</p>}
                  {i === turns.length - 1 && !turn.ask && (
                    <p>
                      {draft.next ??
                        (check
                          ? "Every section has something in it now. Read each one on the right and say if it's right."
                          : "That's all of it. Read it through once, then submit it for review.")}
                    </p>
                  )}
                </Bubble>
              )}
              {turn.status === "failed" && <Notice tone="warn">{turn.problem}</Notice>}
            </div>
          ))}
        {saying !== null && last?.said !== saying && <p className="draft-mine">{saying}</p>}
        {working && here && (
          <p className="draft-working" role="status">
            <AssistantMark size={18} working />{" "}
            {last?.progress && saying === null ? <Reading {...last.progress} /> : "Writing it up…"}
          </p>
        )}
        {draft.canRewrite && saying === null && (
          <Button variant="secondary" className="draft-restyle" disabled={busy} onClick={onRewrite}>
            {last?.rewrites ? "Try again" : "Write it into the template"}
          </Button>
        )}
        <div ref={end} />
      </div>
      {error && <ErrorNotice>{error}</ErrorNotice>}
      {!asking.open && <Notice tone="warn">{asking.says}</Notice>}
      <form
        className="draft-form"
        onSubmit={(event) => {
          event.preventDefault();
          void say(text);
        }}
      >
        <label htmlFor={id} className="visually-hidden">
          Your answer
        </label>
        <textarea
          id={id}
          rows={1}
          maxLength={4000}
          placeholder={
            found.length ? "Sort out what I found first" : "Type your answer, or paste your notes"
          }
          value={text}
          readOnly={shut || working}
          onChange={(event) => {
            setText(event.target.value);
          }}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
            event.preventDefault();
            void say(text);
          }}
        />
        <Button
          type="submit"
          aria-label="Send"
          className="ask-send"
          disabled={shut || working || !text.trim()}
        >
          <ArrowUp size={19} strokeWidth={2} aria-hidden="true" />
        </Button>
      </form>
      <p className="draft-foot">Desk only writes what you tell it. You check every section.</p>
    </section>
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

/** What looked like a password or someone's details. It's settled before the AI reads anything. */
function FoundCard({
  draft: { found },
  busy,
  onSettle,
}: {
  draft: Draft;
  busy: boolean;
  onSettle: (ids: readonly string[], how: "remove" | "fine") => void;
}) {
  return (
    <section className="draft-found" aria-labelledby="draft-found">
      <h2 id="draft-found">
        <ShieldAlert size={18} strokeWidth={1.75} aria-hidden="true" />
        Sort this out before the AI reads it
      </h2>
      <ul>
        {found.map((each) => (
          <li key={each.id}>
            <span>
              <b>{each.says}</b>
              <small>
                <code>{each.shown}</code>,{" "}
                {each.line === null ? "hidden in the file" : `line ${String(each.line)}`}
              </small>
            </span>
            <Button
              small
              disabled={busy}
              onClick={() => {
                onSettle([each.id], "remove");
              }}
            >
              Take it out
            </Button>
            <Button
              small
              variant="secondary"
              disabled={busy}
              onClick={() => {
                onSettle([each.id], "fine");
              }}
            >
              False alarm
            </Button>
          </li>
        ))}
      </ul>
      <p>
        If you take it out, we don't keep the file you uploaded either. A false alarm goes in the
        audit log under your name, without the words.
      </p>
    </section>
  );
}

type Say = (
  section: string,
  what: Parameters<PageProps["api"]["drafts"]["write"]>[2],
) => Promise<boolean>;

const isInFile = (section: DraftSection) => section.state === "in-document";

/** What to do next with a document: fill in what it doesn't say, then submit it. */
function ToFill({
  draft,
  drafts,
  busy,
  onWrite,
  onRest,
  onSubmit,
}: {
  draft: Draft;
  drafts: PageProps["api"]["drafts"];
  busy: boolean;
  onWrite: Say;
  /** Says nobody knows any of the ones that can wait. */
  onRest: () => void;
  onSubmit: () => void;
}) {
  const title = useRef<HTMLHeadingElement>(null);
  // The next version only owes what a review needs, and the rest is in the document below.
  const left = draft.sections
    .filter((each) => each.state === "empty" && (each.needed || !draft.design))
    .sort((a, b) => Number(b.needed) - Number(a.needed));
  const before = useRef(left.length);
  // The section they were in has gone, so the keyboard goes to what's next.
  useEffect(() => {
    if (left.length < before.current) title.current?.focus();
    before.current = left.length;
  }, [left.length]);
  const must = left.filter((each) => each.needed).length;
  const wait = left.length - must;
  if (!left.length) {
    // Its findings come first, when it was sent back with some.
    const open = draft.resolve.some((each) => ["open", "suggested", "asked"].includes(each.is));
    if (!draft.ready || !draft.sharing.mine || open) return null;
    return (
      <section className="to-fill ready" aria-labelledby="to-fill">
        <h2 id="to-fill" ref={title} tabIndex={-1}>
          Ready to submit
        </h2>
        <p>Read it through below. {draft.team.architect ?? "Your architect"} gets it next.</p>
        <Button disabled={busy} onClick={onSubmit}>
          Submit for review
        </Button>
      </section>
    );
  }
  return (
    <section className="to-fill" aria-labelledby="to-fill">
      <h2 id="to-fill" ref={title} tabIndex={-1}>
        {count(left.length, "section")} still to fill in
      </h2>
      <p>
        {must
          ? `Your document doesn't say. ${must === left.length ? "A review needs" : "The review needs"} ${must === 1 ? "the one" : `the ${String(must)}`} marked "Needed".${wait ? ` The rest can wait: say ${wait === 1 ? "it's" : "they're"} not known yet.` : ""}`
          : `Your document doesn't say. Add what you know. ${wait === 1 ? "It" : "Anything else"} can wait: say it's not known yet and you can still submit.`}
      </p>
      {left.map((each) => (
        <Section
          key={each.id}
          section={each}
          original={() => drafts.original(draft.id, { section: each.id })}
          picture={each.id === "diagram" && draft.pictures}
          busy={busy}
          onWrite={onWrite}
        />
      ))}
      {wait > 1 && (
        <Button small variant="secondary" disabled={busy} onClick={onRest}>
          Mark {must ? `the other ${String(wait)}` : "the rest"} as not known yet
        </Button>
      )}
    </section>
  );
}

/** The document. One that came as a file shows its gaps first, and the rest when it's asked for. */
function Sections({
  draft,
  drafts,
  gapsAbove,
  busy,
  onWrite,
}: {
  draft: Draft;
  drafts: PageProps["api"]["drafts"];
  /** The empty ones are in their own card, so they aren't here again. */
  gapsAbove: boolean;
  busy: boolean;
  onWrite: Say;
}) {
  const [whole, setWhole] = useState(false);
  const inFile = draft.sections.filter(isInFile);
  const shown = draft.sections.filter(
    (each) =>
      (whole || !isInFile(each)) &&
      !(gapsAbove && each.state === "empty" && (each.needed || !draft.design)),
  );
  return (
    <>
      {inFile.length > 0 && (
        <p className="draft-has">
          <Check size={16} strokeWidth={2.25} aria-hidden="true" />
          <span>
            Already in your document: {list(inFile.map((each) => each.heading.toLowerCase()))}.
          </span>
          <LinkButton
            onClick={() => {
              setWhole(!whole);
            }}
          >
            {whole ? "Show only the gaps" : "Show all of it"}
          </LinkButton>
        </p>
      )}
      {shown.map((each) => (
        <Section
          key={each.id}
          section={each}
          original={() => drafts.original(draft.id, { section: each.id })}
          picture={each.id === "diagram" && draft.pictures}
          busy={busy}
          onWrite={onWrite}
        />
      ))}
    </>
  );
}

const STATE = {
  "in-document": "In your document",
  "to-check": "Check this",
  done: "Checked",
  empty: "Still to write",
} as const;

function Section({
  section,
  original,
  picture,
  busy,
  onWrite,
}: {
  section: DraftSection;
  /** Their own words, before Desk's. */
  original: () => Promise<Original>;
  /** The diagram could be a picture in one of the files. */
  picture: boolean;
  busy: boolean;
  onWrite: Say;
}) {
  const { id, heading, guide, state, text, from, by, needed, was, changedBy } = section;
  const [comparing, setComparing] = useState(false);
  const [editing, setEditing] = useState(false);
  const [words, setWords] = useState("");
  /** What it said when they started changing it. */
  const [base, setBase] = useState<string | null>(null);
  const moved = editing && text !== base;
  const edit = () => {
    setWords(text ?? "");
    setBase(text);
    setEditing(true);
  };
  const open = isUnknown(section);
  const Icon = state === "to-check" || open ? CircleAlert : Check;
  const write = (what: Parameters<Say>[1]) => {
    void onWrite(id, what).then((worked) => {
      if (worked) setEditing(false);
    });
  };
  const unknown = !needed && (
    <Button
      small
      variant="secondary"
      disabled={busy}
      onClick={() => {
        write({ notKnown: true });
      }}
    >
      Not known yet
    </Button>
  );
  return (
    <article
      id={`section-${id}`}
      className={`draft-section ${open ? "unknown" : LOOK[state]}`}
      aria-labelledby={`draft-${id}`}
    >
      <header>
        <h2 id={`draft-${id}`}>{heading}</h2>
        {state === "empty" && needed && <span className="draft-needed">Needed</span>}
        <span className={state === "empty" ? "visually-hidden" : "draft-state"}>
          {state !== "empty" && <Icon size={14} strokeWidth={2.25} aria-hidden="true" />}
          {open
            ? "Not known yet"
            : state === "done" && was && by === "desk"
              ? was.reworded
                ? "Reworded by Desk"
                : id === "diagram"
                  ? "As you drew it"
                  : "Your words"
              : STATE[state]}
        </span>
        {changedBy && !editing && <span className="draft-by">by {changedBy}</span>}
        {state === "done" && was?.reworded && !editing && (
          <LinkButton
            className="draft-compare-open"
            aria-expanded={comparing}
            aria-label={`${comparing ? "Hide" : "See"} your words: ${heading}`}
            onClick={() => {
              setComparing(!comparing);
            }}
          >
            {comparing ? "Hide your words" : "See your words"}
          </LinkButton>
        )}
        {state === "done" && !editing && (
          <LinkButton aria-label={`Change ${heading}`} onClick={edit}>
            Change
          </LinkButton>
        )}
      </header>
      {editing ? (
        <>
          <Textarea
            aria-label={heading}
            rows={6}
            maxLength={60_000}
            value={words}
            onChange={(event) => {
              setWords(event.target.value);
            }}
          />
          <div className="draft-choices">
            <Button
              small
              disabled={busy || moved || !words.trim()}
              onClick={() => {
                write({ text: words.trim() });
              }}
            >
              Save
            </Button>
            <LinkButton
              onClick={() => {
                setEditing(false);
              }}
            >
              Cancel
            </LinkButton>
          </div>
          {moved && (
            <div className="draft-moved">
              <Notice tone="warn">
                {changedBy ?? "Someone"} changed this section while you were writing. It says this
                now:
              </Notice>
              <Markdown text={text ?? "Nothing"} />
              <div className="draft-choices">
                <Button
                  small
                  variant="secondary"
                  onClick={() => {
                    setBase(text);
                  }}
                >
                  Keep writing mine
                </Button>
                <LinkButton
                  onClick={() => {
                    setEditing(false);
                  }}
                >
                  Use theirs
                </LinkButton>
              </div>
            </div>
          )}
        </>
      ) : (
        <>
          {text === null ? (
            <p className="draft-guide">{guide}</p>
          ) : comparing ? (
            <Compare load={original} text={text} />
          ) : (
            <Markdown text={text} drawn />
          )}
          {state === "to-check" && by === "desk" && from && (
            <p className="draft-from">
              <Quote size={13} strokeWidth={2} aria-hidden="true" />
              <span>From your words: “{from}”</span>
            </p>
          )}
          {state === "to-check" && (
            <div className="draft-choices">
              <Button
                small
                variant="secondary"
                className="draft-right"
                disabled={busy}
                aria-label={`That's right: ${heading}`}
                onClick={() => {
                  write({ right: true });
                }}
              >
                <Check size={15} strokeWidth={2.5} aria-hidden="true" />
                That's right
              </Button>
              <Button small variant="secondary" aria-label={`Change it: ${heading}`} onClick={edit}>
                Change it
              </Button>
              {unknown}
            </div>
          )}
          {state === "empty" && (
            <div className="draft-choices">
              <Button small variant="secondary" aria-label={`Add it: ${heading}`} onClick={edit}>
                Add it
              </Button>
              {picture && (
                <Button
                  small
                  variant="secondary"
                  disabled={busy}
                  onClick={() => {
                    write({ picture: true });
                  }}
                >
                  It's a picture in my file
                </Button>
              )}
              {unknown}
            </div>
          )}
        </>
      )}
    </article>
  );
}

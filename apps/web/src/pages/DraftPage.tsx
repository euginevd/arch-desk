import { Button, Dialog, ErrorNotice, Field, Loading, Notice, Select } from "@arch-desk/ui";
import { CopyCheck, Download, Eye, Trash2, UserPlus } from "lucide-react";
import { useCallback, useEffect, useId, useState } from "react";
import { type Draft, draftUrl, problem, type Received, type Standards } from "../api";
import { nameFrom } from "../components/UploadDesign";
import { Sent } from "../components/Sent";
import type { PageProps } from "../menu";
import { href } from "../route";
import { useChange, useLoaded } from "../use-loaded";
import { usePoll } from "../use-poll";
import { Doubt } from "./draft/Doubt";
import { FoundCard } from "./draft/FoundCard";
import { More } from "./draft/More";
import { NextUp } from "./draft/NextUp";
import { Paper, Progress } from "./draft/Paper";
import { Pictures } from "./draft/Pictures";
import { PrivateCheck } from "./draft/PrivateCheck";
import { Share } from "./draft/Share";
import { StartFrom } from "./draft/StartFrom";
import { ResolveList } from "./draft/ResolveList";
import { Talk } from "./draft/Talk";
import { WhatChanged } from "./draft/WhatChanged";
import { WhatYouChanged } from "./draft/WhatYouChanged";
import { gapsOf, isUnknown, list, type Say, stillNeeded } from "./draft/words";
import { count } from "../design-words";
import "./design/design.css";
import "./DraftPage.css";

/** How often it looks while Desk is writing. */
const POLL_MS = 1000;
/** And while someone else could be working on it too. */
const SHARED_MS = 3000;
const ICON = { size: 17, strokeWidth: 1.75, "aria-hidden": true } as const;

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
  const { data: draft, error, set } = useLoaded(load);
  // A look that set off before the last save would put the old words back.
  const reload = useCallback(async () => {
    const now = await load();
    set((had) => (had && had.updatedAt > now.updatedAt ? had : now));
  }, [load, set]);
  const change = useChange();
  const [sent, setSent] = useState<Received | null>(null);
  const [leaving, setLeaving] = useState(false);
  /** When the draft they're about to submit was last changed, while they're being asked. */
  const [sending, setSending] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const [saving, setSaving] = useState<"saving" | "saved" | "failed" | null>(null);
  /** The section they're answering, and every one that's been a gap since they opened it. */
  const [asked, setAsked] = useState<string | null>(null);
  const [order, setOrder] = useState<readonly string[]>([]);
  const fresh = draft ? gapsOf(draft).filter((each) => !order.includes(each.id)) : [];
  if (fresh.length) setOrder([...order, ...fresh.map((each) => each.id)]);
  const checking = draft?.check?.status === "waiting";
  const writing = checking || draft?.turns.at(-1)?.status === "waiting";
  const shared = !!draft?.sharing.with.length;
  usePoll(reload, (writing || shared) && !sent && !change.busy, writing ? POLL_MS : SHARED_MS);
  /** Counts the pictures they've added, so the list of them looks again. */
  const [pictured, setPictured] = useState(0);
  /** Runs one change, and shows the draft it answers with. */
  const run = (work: () => Promise<Draft>) =>
    change.run(async () => {
      set(await work());
    });

  if (error) return <ErrorNotice>{error}</ErrorNotice>;
  if (!draft) return <Loading>Opening your draft…</Loading>;
  const { sections } = draft;
  const { mine } = draft.sharing;
  const checks = me.features.includes("private-check");
  /** Marked "not known yet" or never answered: a high one holds up the signature, not the sending. */
  const holds = draft.resolve.filter((each) => each.level === "high" && each.is !== "done").length;
  const gaps = gapsOf(draft);
  // The one they're typing in isn't empty any more, but it's still theirs until they say it's done.
  const pinned = sections.find(
    (each) => each.id === asked && (each.state === "empty" || each.state === "to-check"),
  );
  const current = pinned ?? gaps[0];
  const open = order.filter((each) => each === current?.id || gaps.some((gap) => gap.id === each));
  const here = open.indexOf(current?.id ?? "");
  const after = open[here + 1] ?? null;
  const onWrite: Say = async (section, { was, ...what }) => {
    const now = sections.find((each) => each.id === section)?.text ?? null;
    const said = was === undefined ? now : was;
    const worked = await run(() =>
      drafts.write(id, section, shared ? { ...what, was: said } : what),
    );
    // Someone may have got there first, so show what they wrote.
    if (!worked && shared) await reload().catch(() => undefined);
    if (worked && section === current?.id) setAsked(after);
    return worked;
  };
  /** Saved while they type, so nothing on the page waits for it. */
  const onType: Say = async (section, { was, ...what }) => {
    setSaving("saving");
    // Only while they're still on it: a last save as they go to another mustn't bring them back.
    if (section === current?.id) setAsked((now) => (now === asked ? section : now));
    try {
      set(await drafts.write(id, section, shared ? { ...what, was: was ?? null } : what));
      setSaving("saved");
      return true;
    } catch (caught) {
      setSaving("failed");
      change.setError(problem(caught));
      if (shared) await reload().catch(() => undefined);
      return false;
    }
  };
  const show = (section: string) => {
    document.getElementById(`section-${section}`)?.scrollIntoView({ block: "center" });
  };
  const blank =
    !draft.design &&
    !draft.files.length &&
    !draft.turns.length &&
    sections.every((each) => each.state === "empty");
  /** Says nobody knows any of the ones that can wait. */
  const onRest = () =>
    void run(async () => {
      let now = draft;
      for (const each of gaps) {
        if (!each.needed) now = await drafts.write(id, each.id, { notKnown: true, was: null });
      }
      return now;
    });
  /** Starts again from another file, in place of this one. */
  const onReplace = (files: readonly File[], name: string) =>
    void change.run(async () => {
      const next = await drafts.start({ name, team: draft.team.id, files });
      await drafts.remove(id).catch(() => undefined);
      window.location.replace(href("requester", "draft", next.id));
    });
  const started = sections.some((each) => each.state !== "empty" && each.state !== "to-check");
  const needs = stillNeeded(draft);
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
          <p className="draft-why" id="draft-left">
            {mine && needs.length > 0 && !writing && !draft.doubt && (
              <>Still needed: {list(needs)}</>
            )}
            {saving && (
              <span role="status">
                {
                  {
                    saving: "Saving…",
                    saved: "Saved",
                    failed: "Not saved. Keep typing to try again.",
                  }[saving]
                }
              </span>
            )}
          </p>
          <More>
            {mine && (
              <>
                {checks && (
                  <li>
                    <button
                      type="button"
                      disabled={
                        !draft.asking.open ||
                        !started ||
                        draft.found.length > 0 ||
                        change.busy ||
                        writing
                      }
                      onClick={() => void run(() => drafts.check(id))}
                    >
                      <Eye {...ICON} />
                      <span>
                        {checking ? "Checking…" : "Private check"}
                        <small>What the reviewers may raise. Only you see it.</small>
                      </span>
                    </button>
                  </li>
                )}
                <li>
                  <button
                    type="button"
                    onClick={() => {
                      setSharing(true);
                    }}
                  >
                    <UserPlus {...ICON} />
                    Share
                  </button>
                </li>
              </>
            )}
            <li>
              <a href={draftUrl(id, "word")} download>
                <Download {...ICON} />
                Download as Word
              </a>
            </li>
            <li>
              <a href={draftUrl(id, "markdown")} download>
                <Download {...ICON} />
                Download as Markdown
              </a>
            </li>
            {mine && (
              <li className="apart">
                <button
                  type="button"
                  onClick={() => {
                    setLeaving(true);
                  }}
                >
                  <Trash2 {...ICON} />
                  Delete this draft
                </button>
              </li>
            )}
          </More>
          {mine && !draft.doubt && (
            <Button
              disabled={!draft.ready || change.busy || writing}
              aria-describedby="draft-left"
              onClick={() => {
                setSending(draft.updatedAt);
              }}
            >
              Submit for review
            </Button>
          )}
        </div>
      </header>
      {draft.doubt ? (
        <Doubt
          file={draft.files[0] ?? null}
          mine={mine}
          busy={change.busy}
          error={change.error}
          onFile={(file) => {
            onReplace([file], nameFrom(file));
          }}
          onAnyway={() => void run(() => drafts.rewrite(id))}
        />
      ) : (
        <div className="draft-both">
          <Talk
            draft={draft}
            busy={change.busy}
            error={change.error}
            blank={blank}
            // With no AI to sort them, the notes are the summary, in their own words.
            onSay={(said) =>
              run(() =>
                draft.writingHelp
                  ? drafts.ask(id, said)
                  : drafts.write(id, "summary", {
                      ...{ text: said, checked: false as const },
                      ...(shared && { was: null }),
                    }),
              )
            }
            onFiles={(files) => {
              onReplace(files, draft.name || nameFrom(files[0]));
            }}
            onSupport={(files) => void run(() => drafts.support(id, files))}
            onRewrite={() => void run(() => drafts.rewrite(id))}
            onName={(name) => void run(() => save({ name }))}
            onShow={show}
          >
            {current && (
              <NextUp
                key={current.id}
                draft={draft}
                section={current}
                place={{
                  ...{ at: order.indexOf(current.id) + 1, of: order.length },
                  ...{ back: open[here - 1] ?? null, next: after },
                }}
                busy={change.busy || writing}
                error={change.error}
                onGo={setAsked}
                onWrite={onWrite}
                onType={onType}
                onHelp={(section, note) => drafts.help(id, section, note)}
                onPicture={(file) =>
                  run(async () => {
                    if (/\.mmd$/i.test(file.name)) {
                      const code = (await file.text()).trim();
                      const text = `\`\`\`mermaid\n${code}\n\`\`\``;
                      return drafts.write(id, "diagram", { text, checked: false });
                    }
                    await api.pictures.add(id, file);
                    setPictured((n) => n + 1);
                    return drafts.write(id, "diagram", { picture: true });
                  })
                }
                onRest={gaps.some((each) => each.needed) || gaps.length < 2 ? null : onRest}
              />
            )}
          </Talk>
          <section className="draft-page" aria-label="Your solution design">
            {draft.ready && holds > 0 && (
              <p className="draft-holds">
                You can submit it now, but {count(holds, "high finding")} still{" "}
                {holds === 1 ? "stands" : "stand"}. {draft.team.architect ?? "The reviewer"} can't
                sign until {holds === 1 ? "it's" : "they're"} fixed or accepted.
              </p>
            )}
            <Progress draft={draft} />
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
              {checks && draft.check && draft.found.length === 0 && (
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
              {draft.rewrite && (
                <WhatChanged
                  draft={draft}
                  drafts={drafts}
                  busy={change.busy || writing}
                  onPutBack={(left, section) => run(() => drafts.putBack(id, left, section))}
                />
              )}
              <Pictures
                key={pictured}
                draft={draft}
                pictures={api.pictures}
                drafts={drafts}
                onDraft={set}
                onUsed={() => void run(() => drafts.open(id))}
              />
              <Paper
                draft={draft}
                current={blank ? null : (current?.id ?? null)}
                busy={change.busy || writing}
                original={(section) => drafts.original(id, { section })}
                onWrite={onWrite}
                onType={onType}
                onAsk={setAsked}
              />
            </div>
          </section>
        </div>
      )}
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
          patterns={api.rules.standards}
          aiTests={me.features.includes("assurance-team")}
          onAi={(aiSystem) =>
            void run(async () => {
              const now = await save({ aiSystem });
              // Still the draft they read, unless someone else changed the words meanwhile.
              const same = JSON.stringify(now.sections) === JSON.stringify(sections);
              if (same) setSending(now.updatedAt);
              return now;
            })
          }
          onSend={(follows) => {
            void change.run(async () => {
              setSent(await drafts.send(id, sending, follows));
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
  aiTests,
  busy,
  error,
  patterns: load,
  onClose,
  onAi,
  onSend,
}: {
  draft: Draft;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onAi: (aiSystem: boolean) => void;
  /** AI testing is on, so an AI system gets tested before go-live. */
  aiTests: boolean;
  /** The standards in use, for the patterns among them. */
  patterns: () => Promise<Pick<Standards, "rules">>;
  onSend: (follows: string | null) => void;
}) {
  const id = useId();
  const [correct, setCorrect] = useState(false);
  const [follows, setFollows] = useState("");
  const standards = useLoaded(load);
  const patterns = standards.data?.rules.filter((each) => each.type === "pattern") ?? [];
  // One with AI in it, or one that came back, always gets the full review.
  const fast = !aiSystem && !design && patterns.length > 0;
  const look = rewrite?.left.filter((each) => each.look).length ?? 0;
  const unknown = sections.filter(isUnknown).length;
  return (
    <Dialog
      title={`Submit ${name}?`}
      onClose={onClose}
      actions={
        <>
          <Button
            disabled={busy || !correct}
            onClick={() => {
              onSend((fast && follows) || null);
            }}
          >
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
            <small>
              Change this if it's wrong.
              {aiTests && " A system that uses AI can also be tested before go-live."}
            </small>
          </span>
        </label>
      )}
      {fast && (
        <Field
          className="draft-fast"
          label="Is it low risk, and does it follow an approved pattern?"
          hint={
            follows
              ? "One AI reviewer checks it instead of four. If it finds a problem, it gets the full review. A person still signs."
              : "Pick the pattern for a shorter review, with one AI reviewer instead of four."
          }
        >
          <Select
            value={follows}
            onChange={(event) => {
              setFollows(event.target.value);
            }}
          >
            <option value="">No, give it the full review</option>
            {patterns.map((each) => (
              <option key={each.id} value={each.id}>
                {each.name}
              </option>
            ))}
          </Select>
        </Field>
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

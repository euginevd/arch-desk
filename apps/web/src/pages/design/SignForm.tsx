import {
  type Brand,
  Button,
  Dialog,
  ErrorNotice,
  Field,
  Input,
  LevelBadge,
  LinkButton,
  Notice,
  Textarea,
} from "@arch-desk/ui";
import { type SubmitEvent, useEffect, useState } from "react";
import {
  ApiError,
  type DesignCondition,
  type DesignDraft,
  type DesignFinding,
  type DesignResult,
  type ModelledThreat,
  problem,
  type ReviewApi,
  type ReviewedDesign,
} from "../../api";
import { day } from "../../when";
import { Paper } from "./Paper";
import { byUrgency, dateBox, RESULT } from "./words";
import "./sign.css";

/** A condition being written. */
export interface Row extends DesignCondition {
  key: number;
}
interface Words {
  summary: string;
  openPoints: string[];
  tradeOffs: DesignDraft["tradeOffs"];
  conditions: Row[];
}
const wordsOf = (says: DesignDraft): Words => ({
  summary: says.summary,
  openPoints: says.openPoints.map((point) => point.text),
  tradeOffs: says.tradeOffs,
  conditions: says.conditions.map((each, key) => ({ ...each, key })),
});
/** The rows someone has started. An empty one is left out. */
export const filled = (rows: readonly Row[]): DesignCondition[] =>
  rows
    .map(({ text, owner, dueOn }) => ({ text: text.trim(), owner: owner.trim(), dueOn }))
    .filter(({ text, owner, dueOn }) => text || owner || dueOn);
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export function Conditions({
  rows,
  needed,
  followed = false,
  owner,
  onChange,
}: {
  rows: readonly Row[];
  needed: boolean;
  /** Says where they're followed up. */
  followed?: boolean;
  /** Who sent the design. A new condition starts as theirs, and the box can say someone else. */
  owner: string;
  onChange: (rows: Row[]) => void;
}) {
  const set = (key: number, change: Partial<DesignCondition>) => {
    onChange(rows.map((row) => (row.key === key ? { ...row, ...change } : row)));
  };
  return (
    <fieldset className="sign-conditions">
      <legend>
        Conditions
        {followed && (
          <small className="not-connected">
            <i aria-hidden="true" />
            Jira isn&apos;t connected, so they&apos;re followed up here
          </small>
        )}
      </legend>
      {rows.map((row, i) => {
        const started = Boolean(row.text || row.owner || row.dueOn) || (needed && i === 0);
        return (
          <div key={row.key} className="sign-condition">
            <Field label={`Condition ${String(i + 1)}`} className="wide">
              <Textarea
                rows={2}
                required={started}
                maxLength={4000}
                value={row.text}
                onChange={(event) => {
                  set(row.key, { text: event.target.value });
                }}
              />
            </Field>
            <Field label="Who owns it">
              <Input
                required={started}
                maxLength={300}
                value={row.owner}
                onChange={(event) => {
                  set(row.key, { owner: event.target.value });
                }}
              />
            </Field>
            <Field label="By when">
              <Input
                type="date"
                required={started}
                value={row.dueOn}
                onChange={(event) => {
                  set(row.key, { dueOn: event.target.value });
                }}
              />
            </Field>
            <LinkButton
              aria-label={`Remove condition ${String(i + 1)}`}
              onClick={() => {
                onChange(rows.filter((each) => each.key !== row.key));
              }}
            >
              Remove
            </LinkButton>
          </div>
        );
      })}
      <Button
        variant="secondary"
        small
        onClick={() => {
          const key = Math.max(-1, ...rows.map((row) => row.key)) + 1;
          onChange([...rows, { key, text: "", owner, dueOn: dateBox(30) }]);
        }}
      >
        Add a condition
      </Button>
    </fieldset>
  );
}

/** Asks before a link takes the person away from words they haven't sent. */
export function useLeaving(dirty: boolean) {
  const [to, setTo] = useState<string | null>(null);
  useEffect(() => {
    if (!dirty) return;
    const click = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest("a[href^='#/']") : null;
      const page = link?.getAttribute("href");
      if (!page || event.ctrlKey || event.metaKey || event.shiftKey) return;
      event.preventDefault();
      event.stopPropagation();
      setTo(page);
    };
    const unload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    document.addEventListener("click", click, true);
    window.addEventListener("beforeunload", unload);
    return () => {
      document.removeEventListener("click", click, true);
      window.removeEventListener("beforeunload", unload);
    };
  }, [dirty]);
  return { to, setTo };
}

/** Accept a finding until a date, instead of having it fixed first. Each one is a record. */
function Exceptions({
  findings,
  onAccept,
}: {
  findings: readonly DesignFinding[];
  onAccept: (finding: DesignFinding) => void;
}) {
  const sorted = byUrgency(findings);
  const accepted = sorted.filter((each) => each.status === "accepted");
  // A low finding is only advice, so there's nothing to accept.
  const open = sorted.filter((each) => each.status === "open" && each.level !== "low");
  if (!accepted.length && !open.length) return null;
  return (
    <section className="sign-exceptions" aria-labelledby="sign-exceptions">
      <h2 id="sign-exceptions">
        Risks to accept
        {open.some((each) => each.level === "high") && (
          <small>A high finding is fixed, or accepted until a date, before anyone signs</small>
        )}
      </h2>
      <ul>
        {accepted.map((each) => (
          <li key={each.id}>
            <LevelBadge level={each.level} />
            <span>{each.title}</span>
            <small>{each.exception ? `Until ${day(each.exception.endsOn)}` : "Accepted"}</small>
          </li>
        ))}
        {open.map((each) => (
          <li key={each.id}>
            <LevelBadge level={each.level} />
            <span>{each.title}</span>
            <LinkButton
              aria-label={`Accept until a date, ${each.id}`}
              onClick={() => {
                onAccept(each);
              }}
            >
              Accept until a date
            </LinkButton>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** What to do about a threat. It leaves out the remark on what the design doesn't show, when there's more. */
const toDo = ({ missing, title }: ModelledThreat) =>
  missing?.replace(/^The diagram and data (?:don't|don’t|do not) [^.]*\.\s+(?=\S)/, "") ?? title;

/** High threats nothing in the design answers. They don't stop a decision, but nobody should miss them. */
function OpenThreats({
  threats,
  written,
  onCondition,
}: {
  threats: readonly ModelledThreat[];
  /** The conditions so far, so one isn't added twice. */
  written: readonly Row[];
  onCondition: (threat: ModelledThreat) => void;
}) {
  if (!threats.length) return null;
  return (
    <section className="sign-exceptions" aria-labelledby="sign-threats">
      <h2 id="sign-threats">
        High threats still open
        <small>The reviewers&apos; suggestion doesn&apos;t count these</small>
      </h2>
      <ul>
        {threats.map((each) => (
          <li key={each.id}>
            <LevelBadge level={each.level} />
            <span>{each.title}</span>
            {written.some(({ text }) => text.startsWith(`${each.id}:`)) ? (
              <small>Added as a condition</small>
            ) : (
              <LinkButton
                aria-label={`Make it a condition, ${each.id}`}
                onClick={() => {
                  onCondition(each);
                }}
              >
                Make it a condition
              </LinkButton>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

const CHOICE = {
  approve: "As it is, with nothing to follow up",
  "approve-with-conditions": "They build it, and meet each one by its date",
  "send-back": "They change it and submit a revised design",
  reject: "It doesn't go ahead. It takes no revised design",
} as const;

interface SignFormProps {
  /** What it opens on, when the person has said already. */
  start?: DesignResult | undefined;
  api: ReviewApi;
  page: ReviewedDesign;
  /** Whose decision it is, at the top of the record. */
  brand: Brand;
  /** The person's name, as it will be on the record. */
  name: string;
  /** Opens a finding, ready to accept it. */
  onAccept: (finding: DesignFinding) => void;
  /** Reads the design again. */
  reload: () => Promise<void>;
  /** Says what was done. */
  onDecided: (says: string) => Promise<void>;
}

/** The decision, and beside it the record as it will read. The server checks all of it again. */
export function SignForm(props: SignFormProps) {
  const { decision, review } = props.page;
  const says = decision?.says;
  if (!decision || !says || !review) return null;
  return <Form key={decision.id} {...{ ...props, decision, says, review }} />;
}

function Form({
  api,
  page,
  brand,
  name,
  start: picked,
  onAccept,
  reload,
  onDecided,
  decision,
  says,
  review,
}: SignFormProps & {
  decision: NonNullable<ReviewedDesign["decision"]>;
  says: DesignDraft;
  review: NonNullable<ReviewedDesign["review"]>;
}) {
  // A medium finding can only be signed with a condition (docs/ai-reviewers.md 4.1).
  const medium = review.findings.some((each) => each.level === "medium" && each.status === "open");
  const [words, setWords] = useState(() => wordsOf(says));
  /** The revision these words started from. */
  const [base, setBase] = useState(decision.revision);
  const [saved, setSaved] = useState(says);
  const [result, setResult] = useState<DesignResult>(
    picked ?? (medium && says.result === "approve" ? "approve-with-conditions" : says.result),
  );
  const [reasons, setReasons] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const change = (part: Partial<Words>) => {
    setWords({ ...words, ...part });
    setNote(null);
  };
  const start = wordsOf(saved);
  const dirty =
    words.summary.trim() !== start.summary ||
    !same(words.openPoints, start.openPoints) ||
    !same(words.tradeOffs, start.tradeOffs) ||
    !same(filled(words.conditions), filled(start.conditions));
  const { to: leaving, setTo: setLeaving } = useLeaving(dirty || Boolean(reasons.trim()));
  /** The draft moved on after these words were loaded, and there are words here to lose. */
  const theirs = decision.revision > base && dirty ? says : null;
  const { blocks } = decision;
  // Going ahead has to wait for these. Asking for changes or rejecting doesn't.
  const goesAhead = result === "approve" || result === "approve-with-conditions";
  const blocked = goesAhead && blocks.length > 0;
  /** What they still have to write before the button works. */
  const missing = [
    ...(result === "approve-with-conditions" && !filled(words.conditions).length
      ? ["add a condition"]
      : []),
    ...(reasons.trim() ? [] : ["write your reasons"]),
  ];

  const takeTheirs = () => {
    setWords(wordsOf(says));
    setSaved(says);
    setBase(decision.revision);
    setError(null);
  };
  // Accepting a finding moves the draft on too. With nothing typed, the new one just shows.
  if (decision.revision > base && !dirty && !busy) takeTheirs();
  const keepMine = () => {
    // An open point that's gone since can't be saved, so theirs stand when the number differs.
    if (words.openPoints.length !== says.openPoints.length) {
      setWords({ ...words, openPoints: wordsOf(says).openPoints });
    }
    setSaved(says);
    setBase(decision.revision);
    setError(null);
  };

  /** Saves what was changed, and answers with the revision that has it. */
  async function save(): Promise<number> {
    if (!dirty) return base;
    const conditions = filled(words.conditions);
    const tradeOffs = words.tradeOffs.map((each) => ({
      ...each,
      option: each.option.trim(),
      why: each.why.trim(),
    }));
    const next = {
      summary: words.summary.trim(),
      openPoints: words.openPoints.map((each) => each.trim()),
      tradeOffs,
      conditions,
    };
    const revision = await api.editDraft(decision.id, {
      revision: base,
      ...next,
      // Approving with none is for the signature to say. A draft that asks for some keeps them.
      conditions: conditions.length ? conditions : undefined,
    });
    setBase(revision);
    setSaved({
      ...saved,
      ...next,
      openPoints: saved.openPoints.map((each, i) => ({
        ...each,
        text: next.openPoints[i] ?? each.text,
      })),
    });
    setWords({ ...next, conditions: conditions.map((each, key) => ({ ...each, key })) });
    return revision;
  }

  async function run(work: () => Promise<void>) {
    setBusy(true);
    setError(null);
    setNote(null);
    try {
      await work();
    } catch (caught) {
      setError(problem(caught));
      if (caught instanceof ApiError && ["changed", "decided"].includes(caught.reason ?? "")) {
        // Reading it again shows what the other person did. Failing at that changes nothing here.
        await reload().catch(() => undefined);
        if (caught.reason === "changed") setError(null);
      }
    } finally {
      setBusy(false);
    }
  }

  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const press =
      event.nativeEvent instanceof globalThis.SubmitEvent && event.nativeEvent.submitter;
    if (press && press.getAttribute("value") === "save") {
      void run(async () => {
        await save();
        await reload();
        setNote("Saved. It's still a draft.");
      });
      return;
    }
    void run(async () => {
      if (result === "send-back" || result === "reject") {
        const revision = await save();
        await api.decide(decision.id, { result, reasons: reasons.trim(), revision });
        await onDecided(
          result === "reject"
            ? `Rejected ${page.name}, signed in your name`
            : `Requested changes to ${page.name}`,
        );
        return;
      }
      const conditions = result === "approve" ? [] : filled(words.conditions);
      const revision = await save();
      await api.decide(decision.id, { result, reasons: reasons.trim(), conditions, revision });
      await onDecided(`Signed the decision for ${page.name}`);
    });
  };
  const off = busy || theirs !== null;

  return (
    <>
      <form className="sign-form sign-page" aria-label="The decision" onSubmit={submit}>
        <div className="sign-main">
          {theirs && (
            <Notice tone="warn" role="alert">
              <p>
                <b>This draft changed after you opened it.</b> Your words are still here. Nothing is
                saved until you choose.
              </p>
              <details>
                <summary>Read theirs</summary>
                <p>{theirs.summary}</p>
                <ul>
                  {theirs.conditions.map((each) => (
                    <li key={each.text}>
                      {each.text} {each.owner}, by {each.dueOn}
                    </li>
                  ))}
                </ul>
              </details>
              <span className="actions">
                <Button variant="secondary" small onClick={takeTheirs}>
                  Use theirs
                </Button>
                <Button variant="secondary" small onClick={keepMine}>
                  Keep mine
                </Button>
              </span>
            </Notice>
          )}
          <fieldset className="choices sign-choices">
            <legend className="visually-hidden">Your decision</legend>
            {(["approve", "approve-with-conditions", "send-back", "reject"] as const).map(
              (each) => (
                <label key={each}>
                  <input
                    type="radio"
                    name="result"
                    checked={result === each}
                    disabled={each === "approve" && medium}
                    onChange={() => {
                      setResult(each);
                    }}
                  />
                  <b>{RESULT[each]}</b>{" "}
                  <small>
                    {each === "approve" && medium
                      ? "Not while a medium finding is open"
                      : says.result === each
                        ? "The Chief reviewer suggests this"
                        : CHOICE[each]}
                  </small>
                </label>
              ),
            )}
          </fieldset>
          {result === "approve-with-conditions" && (
            <Conditions
              rows={words.conditions}
              needed
              followed
              owner={page.submittedBy.name}
              onChange={(conditions) => {
                change({ conditions });
              }}
            />
          )}
          {result !== "reject" && (
            <OpenThreats
              threats={(page.threatModel?.kept?.threats ?? []).filter(
                (each) => each.level === "high" && each.missing,
              )}
              written={result === "approve-with-conditions" ? words.conditions : []}
              onCondition={(threat) => {
                const rows = words.conditions.filter((row) => row.text.trim());
                const key = Math.max(-1, ...rows.map((row) => row.key)) + 1;
                const text = `${threat.id}: ${toDo(threat)}`;
                change({
                  conditions: [
                    ...rows,
                    { key, text, owner: page.submittedBy.name, dueOn: dateBox(30) },
                  ],
                });
                setResult("approve-with-conditions");
              }}
            />
          )}
          {result !== "reject" && <Exceptions findings={review.findings} onAccept={onAccept} />}
          <Field
            label={
              result === "send-back"
                ? "What has to change, and why"
                : result === "reject"
                  ? "Why it shouldn't go ahead"
                  : "Your reasons"
            }
            hint={
              result === "send-back"
                ? `${page.submittedBy.name} sees this, and has to submit a revised design. If you only have a question, ask it in Messages instead.`
                : `They go on the record in your name, and ${page.submittedBy.name} sees them.`
            }
          >
            <Textarea
              rows={4}
              maxLength={4000}
              value={reasons}
              onChange={(event) => {
                setReasons(event.target.value);
              }}
            />
          </Field>
          {!reasons && result !== "reject" && (
            <LinkButton
              className="sign-start"
              onClick={() => {
                setReasons(words.summary);
              }}
            >
              Start from the Chief reviewer&apos;s words
            </LinkButton>
          )}

          <details
            className="sign-edit"
            // A box that isn't right can't be shown while this is folded.
            onInvalidCapture={(event) => {
              event.currentTarget.open = true;
            }}
          >
            <summary>Edit the draft&apos;s words</summary>
            <div>
              <Field label="Summary">
                <Textarea
                  rows={4}
                  required
                  maxLength={4000}
                  value={words.summary}
                  onChange={(event) => {
                    change({ summary: event.target.value });
                  }}
                />
              </Field>

              {saved.openPoints.length > 0 && (
                <fieldset>
                  <legend>Open points</legend>
                  {saved.openPoints.map((point, i) => {
                    const label = `${{ disagreement: "The AI reviewers disagree", "open-finding": "Still open", gap: "Missing from the review" }[point.kind]}${point.findingId ? `, ${point.findingId}` : ""}`;
                    return (
                      <Field key={`${point.kind} ${String(i)}`} label={label}>
                        <Textarea
                          rows={2}
                          required
                          maxLength={4000}
                          readOnly={point.kind === "gap"}
                          value={words.openPoints[i] ?? ""}
                          onChange={(event) => {
                            change({
                              openPoints: words.openPoints.map((each, n) =>
                                n === i ? event.target.value : each,
                              ),
                            });
                          }}
                        />
                      </Field>
                    );
                  })}
                </fieldset>
              )}

              {words.tradeOffs.length > 0 && (
                <fieldset>
                  <legend>Trade-offs</legend>
                  {words.tradeOffs.map((each, i) => (
                    <Field key={i} label={`${each.option}${each.chosen ? " (chosen)" : ""}`}>
                      <Textarea
                        rows={2}
                        required
                        maxLength={4000}
                        value={each.why}
                        onChange={(event) => {
                          change({
                            tradeOffs: words.tradeOffs.map((old, n) =>
                              n === i ? { ...old, why: event.target.value } : old,
                            ),
                          });
                        }}
                      />
                    </Field>
                  ))}
                </fieldset>
              )}
            </div>
          </details>
        </div>
        <aside className="sign-side">
          <Paper
            {...{ page, brand, name, result }}
            id={decision.id}
            reasons={reasons.trim()}
            conditions={result === "approve-with-conditions" ? filled(words.conditions) : []}
          />
          {blocked && (
            <Notice tone="warn" id="why-not">
              <b>It can&apos;t be signed yet.</b>
              {blocks.map((block) => (
                <p key={block.reason}>{block.message}</p>
              ))}
            </Notice>
          )}
          {error && <ErrorNotice>{error}</ErrorNotice>}
          {note && (
            <Notice tone="good" role="status">
              {note}
            </Notice>
          )}
          <div className="sign-foot">
            <Button
              type="submit"
              value="decide"
              aria-describedby={blocked ? "why-not" : undefined}
              disabled={off || blocked || missing.length > 0}
            >
              {result === "send-back"
                ? "Request changes"
                : result === "reject"
                  ? `Reject and sign as ${name}`
                  : `Sign as ${name}`}
            </Button>
            {dirty && (
              <Button type="submit" value="save" variant="secondary" disabled={off}>
                Save the draft
              </Button>
            )}
            <small>
              {result === "send-back" && !missing.length
                ? "The findings stay on the record. The revised design starts again at intake."
                : !off && !blocked && missing.length
                  ? `First, ${missing.join(" and ")}.`
                  : "Signing locks this record."}
            </small>
          </div>
        </aside>
      </form>
      {leaving !== null && (
        <Dialog
          title="Leave without saving?"
          onClose={() => {
            setLeaving(null);
          }}
          actions={
            <>
              <Button
                onClick={() => {
                  setLeaving(null);
                  window.location.hash = leaving;
                }}
              >
                Leave
              </Button>
              <Button
                variant="secondary"
                data-autofocus
                onClick={() => {
                  setLeaving(null);
                }}
              >
                Keep editing
              </Button>
            </>
          }
        >
          <p>What you&apos;ve changed here isn&apos;t saved.</p>
        </Dialog>
      )}
    </>
  );
}

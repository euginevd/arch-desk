import {
  AssistantMark,
  Button,
  Dialog,
  Drawer,
  ErrorNotice,
  Field,
  Input,
  LinkButton,
  Notice,
  Textarea,
} from "@arch-desk/ui";
import { type SubmitEvent, useState } from "react";
import {
  ApiError,
  type DesignCondition,
  type DesignDraft,
  type DesignResult,
  problem,
  type ReviewApi,
  type ReviewedDesign,
} from "../../api";
import { dateBox, RESULT } from "./words";

interface Row extends DesignCondition {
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
const filled = (rows: readonly Row[]): DesignCondition[] =>
  rows
    .map(({ text, owner, dueOn }) => ({ text: text.trim(), owner: owner.trim(), dueOn }))
    .filter(({ text, owner, dueOn }) => text || owner || dueOn);
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function Conditions({
  rows,
  needed,
  onChange,
}: {
  rows: readonly Row[];
  needed: boolean;
  onChange: (rows: Row[]) => void;
}) {
  const set = (key: number, change: Partial<DesignCondition>) => {
    onChange(rows.map((row) => (row.key === key ? { ...row, ...change } : row)));
  };
  return (
    <fieldset className="sign-conditions">
      <legend>Conditions</legend>
      {rows.map((row, i) => {
        const started = Boolean(row.text || row.owner || row.dueOn) || (needed && i === 0);
        return (
          <div key={row.key} className="sign-condition">
            <Field label={`Condition ${String(i + 1)}: what has to be done`} className="wide">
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
          onChange([...rows, { key, text: "", owner: "", dueOn: dateBox(30) }]);
        }}
      >
        Add a condition
      </Button>
    </fieldset>
  );
}

interface SignPanelProps {
  api: ReviewApi;
  page: ReviewedDesign;
  /** The person's name, as it will be on the record. */
  name: string;
  /** Opened from Send back, so that's picked already. */
  sendBack: boolean;
  onClose: () => void;
  /** Reads the design again. */
  reload: () => Promise<void>;
  /** Says what was done, and closes this. */
  onDecided: (says: string) => Promise<void>;
}

/** The draft, to edit, then sign or send back. The server checks all of it again. */
export function SignPanel({
  api,
  page,
  name,
  sendBack,
  onClose,
  reload,
  onDecided,
}: SignPanelProps) {
  const { decision, review } = page;
  const says = decision?.says;
  if (!decision || !says || !review) return null;
  return (
    <SignForm
      {...{ api, page, name, sendBack, onClose, reload, onDecided, decision, says, review }}
    />
  );
}

function SignForm({
  api,
  page,
  name,
  sendBack,
  onClose,
  reload,
  onDecided,
  decision,
  says,
  review,
}: SignPanelProps & {
  decision: NonNullable<ReviewedDesign["decision"]>;
  says: DesignDraft;
  review: NonNullable<ReviewedDesign["review"]>;
}) {
  // A medium finding can only be signed with a condition (docs/architects.md 4.1).
  const medium = review.findings.some((each) => each.level === "medium" && each.status === "open");
  const [words, setWords] = useState(() => wordsOf(says));
  /** The revision these words started from. */
  const [base, setBase] = useState(decision.revision);
  const [saved, setSaved] = useState(says);
  const [result, setResult] = useState<DesignResult>(
    sendBack
      ? "send-back"
      : medium && says.result === "approve"
        ? "approve-with-conditions"
        : says.result,
  );
  const [reasons, setReasons] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);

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
  /** Someone else saved after these words were loaded. */
  const theirs = decision.revision > base ? says : null;
  const { blocks } = decision;
  const blocked = result !== "send-back" && blocks.length > 0;

  const useTheirs = () => {
    setWords(wordsOf(says));
    setSaved(says);
    setBase(decision.revision);
    setError(null);
  };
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
      if (result === "send-back") {
        const revision = await save();
        await api.decide(decision.id, { result, reasons: reasons.trim(), revision });
        await onDecided(`Sent ${page.name} back to the project team`);
        return;
      }
      const conditions = result === "approve" ? [] : filled(words.conditions);
      const revision = await save();
      await api.decide(decision.id, { result, reasons: reasons.trim(), conditions, revision });
      await onDecided(`Signed the decision for ${page.name}`);
    });
  };
  const close = () => {
    if (dirty || reasons.trim()) setLeaving(true);
    else onClose();
  };
  const { source, version } = review.rules;
  const off = busy || theirs !== null;

  return (
    <Drawer title="Sign the design decision" mark={<AssistantMark size={24} />} onClose={close}>
      <form className="sign-form" aria-label="The decision" onSubmit={submit}>
        {theirs && (
          <Notice tone="warn" role="alert">
            <p>
              <b>Someone changed this draft after you opened it.</b> Your words are still here.
              Nothing is saved until you choose.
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
              <Button variant="secondary" small onClick={useTheirs}>
                Use theirs
              </Button>
              <Button variant="secondary" small onClick={keepMine}>
                Keep mine
              </Button>
            </span>
          </Notice>
        )}
        <dl className="kv">
          <dt>Design</dt>
          <dd>
            {page.name}, version {page.shown}
          </dd>
          <dt>Rules</dt>
          <dd>
            {source}
            {version !== null && `, version ${String(version)}`}
          </dd>
          <dt>Agents</dt>
          <dd>All five, versions recorded</dd>
        </dl>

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
              const label = `${{ disagreement: "The architects disagree", "open-finding": "Still open", gap: "Missing from the review" }[point.kind]}${point.findingId ? `, ${point.findingId}` : ""}`;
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

        <fieldset className="choices">
          <legend>Your decision</legend>
          {(["approve", "approve-with-conditions", "send-back"] as const).map((each) => (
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
              {RESULT[each]}
              {says.result === each && <small>The agents&apos; draft</small>}
            </label>
          ))}
          {medium && (
            <p className="muted small">
              A medium finding is open, so approving needs a condition with a date.
            </p>
          )}
        </fieldset>
        {result === "approve-with-conditions" && (
          <Conditions
            rows={words.conditions}
            needed
            onChange={(conditions) => {
              change({ conditions });
            }}
          />
        )}
        <Field
          label={result === "send-back" ? "What has to change, and why" : "Your reasons"}
          hint="Needed before you decide. They go on the record, in your name."
        >
          <Textarea
            rows={3}
            maxLength={4000}
            value={reasons}
            onChange={(event) => {
              setReasons(event.target.value);
            }}
          />
        </Field>

        {blocks.length > 0 && (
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
        <p className="muted small">
          {result === "send-back"
            ? "The draft and its findings stay on the record. A new version starts again at intake."
            : "Once you sign, this record is locked. A later change makes a new one. Signing needs a sign-in from the last 10 minutes."}
        </p>
        <div className="actions">
          <Button
            type="submit"
            value="decide"
            aria-describedby={blocked ? "why-not" : undefined}
            disabled={
              off ||
              blocked ||
              !reasons.trim() ||
              (result === "approve-with-conditions" && !filled(words.conditions).length)
            }
          >
            {result === "send-back" ? "Send back" : `Sign as ${name}`}
          </Button>
          <Button type="submit" value="save" variant="secondary" disabled={off || !dirty}>
            Save the draft
          </Button>
        </div>
      </form>
      {leaving && (
        <Dialog
          title="Leave without saving?"
          onClose={() => {
            setLeaving(false);
          }}
          actions={
            <>
              <Button onClick={onClose}>Leave</Button>
              <Button
                variant="secondary"
                data-autofocus
                onClick={() => {
                  setLeaving(false);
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
    </Drawer>
  );
}

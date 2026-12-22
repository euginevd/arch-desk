import {
  Button,
  ButtonLink,
  ErrorNotice,
  Field,
  Input,
  LinkButton,
  Panel,
  StatusBadge,
  Table,
  Textarea,
} from "@arch-desk/ui";
import { type SubmitEvent, useState } from "react";
import {
  ApiError,
  type Api,
  type DecisionResult,
  packUrl,
  type ReviewBody,
  type SignDecision,
  type SignOff,
} from "../api";

// Sign off (Prove, white team and the architect): the go-live decision. On the desk, the
// architect picks go, go with conditions or no-go, says why, and adds conditions, each with an
// owner and a due date. Signing needs a sign-in from the last ten minutes, builds the evidence
// pack and locks the review. Once signed, both sides see the decision and download the pack.

export const RESULT_LABEL: Record<DecisionResult, string> = {
  go: "Go",
  "go-with-conditions": "Go with conditions",
  "no-go": "No-go",
};

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-AU", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

const day = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString("en-AU", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });

type Row = { key: number; text: string; owner: string; dueOn: string };

interface SignOffViewProps {
  api: Api;
  /** The organisation, in the console. null on the desk. */
  org: string | null;
  reviewId: string;
  signoff: SignOff | null;
  /** The desk, while the review waits for sign-off. */
  canSign: boolean;
  /** What the reviewer proposed, to start the form from. */
  proposed: DecisionResult | null;
  onSaved: (body: ReviewBody) => void;
}

export function SignOffView({
  api,
  org,
  reviewId,
  signoff,
  canSign,
  proposed,
  onSaved,
}: SignOffViewProps) {
  const [result, setResult] = useState<DecisionResult>(proposed ?? "go-with-conditions");
  const [rows, setRows] = useState<Row[]>([{ key: 1, text: "", owner: "", dueOn: "" }]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reauth, setReauth] = useState(false);

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget.elements.namedItem("reasons");
    const reasons = element instanceof HTMLTextAreaElement ? element.value.trim() : "";
    const decision: SignDecision = {
      result,
      reasons,
      conditions:
        result === "go"
          ? []
          : rows
              .filter((r) => r.text.trim() || r.owner.trim() || r.dueOn)
              .map((r) => ({ text: r.text.trim(), owner: r.owner.trim(), dueOn: r.dueOn })),
    };
    setBusy(true);
    setError(null);
    setReauth(false);
    try {
      onSaved(await api.sign(reviewId, decision));
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Something went wrong.");
      setReauth(caught instanceof ApiError && caught.status === 401);
    } finally {
      setBusy(false);
    }
  }

  async function signInAgain() {
    await api.signOut().catch(() => undefined);
    window.location.reload();
  }

  const update = (key: number, change: Partial<Row>) => {
    setRows(rows.map((r) => (r.key === key ? { ...r, ...change } : r)));
  };

  if (signoff) {
    return (
      <Panel
        title="Go-live decision"
        note={
          <>
            <StatusBadge status={signoff.result} />
            Signed by {signoff.signedBy.name}, {when(signoff.signedAt)}
          </>
        }
        actions={
          <>
            <ButtonLink href={packUrl(api.side, org, reviewId)} download>
              Download the evidence pack
            </ButtonLink>
            <a className="link-button" href={packUrl(api.side, org, reviewId, true)} download>
              Raw trace
            </a>
          </>
        }
      >
        <p className="signoff-reasons">{signoff.reasons}</p>
        {signoff.conditions.length > 0 && (
          <Table label="Conditions">
            <thead>
              <tr>
                <th scope="col">Condition</th>
                <th scope="col">Owner</th>
                <th scope="col">Due</th>
              </tr>
            </thead>
            <tbody>
              {signoff.conditions.map((c) => (
                <tr key={c.id}>
                  <td>{c.text}</td>
                  <td>{c.owner}</td>
                  <td>{day(c.dueOn)}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
        <p className="signoff-hash">
          Pack SHA-256 <code>{signoff.packSha256}</code>
        </p>
      </Panel>
    );
  }

  if (!canSign) {
    return <Panel title="Go-live decision" note="Not signed off yet." />;
  }

  return (
    <Panel
      title="Sign off"
      note="Signing builds the evidence pack and locks the review. It needs a sign-in from the last 10 minutes."
    >
      <form className="signoff-form" aria-label="Sign off" onSubmit={(e) => void submit(e)}>
        <fieldset className="signoff-results">
          <legend>Decision</legend>
          {(["go", "go-with-conditions", "no-go"] as const).map((each) => (
            <label key={each} className={`signoff-choice${result === each ? " on" : ""}`}>
              <input
                type="radio"
                name="result"
                value={each}
                checked={result === each}
                onChange={() => {
                  setResult(each);
                }}
              />
              {RESULT_LABEL[each]}
              {proposed === each && <span className="signoff-proposed">Proposed</span>}
            </label>
          ))}
        </fieldset>
        <Field label="Why">
          <Textarea name="reasons" required maxLength={2000} rows={3} />
        </Field>
        {result !== "go" && (
          <fieldset className="signoff-conditions">
            <legend>Conditions{result === "no-go" ? " (optional)" : ""}</legend>
            {rows.map((r, i) => (
              <div key={r.key} className="signoff-condition">
                <Field label={`Condition ${String(i + 1)}`}>
                  <Input
                    value={r.text}
                    required={result === "go-with-conditions" && i === 0}
                    maxLength={500}
                    onChange={(e) => {
                      update(r.key, { text: e.target.value });
                    }}
                  />
                </Field>
                <Field label="Owner">
                  <Input
                    value={r.owner}
                    required={Boolean(r.text)}
                    maxLength={120}
                    onChange={(e) => {
                      update(r.key, { owner: e.target.value });
                    }}
                  />
                </Field>
                <Field label="Due">
                  <Input
                    type="date"
                    value={r.dueOn}
                    required={Boolean(r.text)}
                    onChange={(e) => {
                      update(r.key, { dueOn: e.target.value });
                    }}
                  />
                </Field>
                {rows.length > 1 && (
                  <LinkButton
                    aria-label={`Remove condition ${String(i + 1)}`}
                    onClick={() => {
                      setRows(rows.filter((x) => x.key !== r.key));
                    }}
                  >
                    Remove
                  </LinkButton>
                )}
              </div>
            ))}
            <LinkButton
              onClick={() => {
                setRows([
                  ...rows,
                  { key: Math.max(...rows.map((x) => x.key)) + 1, text: "", owner: "", dueOn: "" },
                ]);
              }}
            >
              Add a condition
            </LinkButton>
          </fieldset>
        )}
        {error && (
          <ErrorNotice>
            {error}{" "}
            {reauth && <LinkButton onClick={() => void signInAgain()}>Sign in again</LinkButton>}
          </ErrorNotice>
        )}
        <span className="threat-actions">
          <Button type="submit" disabled={busy}>
            Sign off: {RESULT_LABEL[result]}
          </Button>
        </span>
      </form>
    </Panel>
  );
}

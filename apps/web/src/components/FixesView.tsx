import {
  Badge,
  Button,
  ErrorNotice,
  Field,
  Input,
  LinkButton,
  Panel,
  type Tone,
} from "@arch-desk/ui";
import { type SubmitEvent, useState } from "react";
import { ApiError, type TestingApi, type Finding, type Proposal, type ReviewBody } from "../api";

// Fix and Prevent (green team): the fixer's fix and guardrail for each confirmed finding. The
// architect approves or rejects each one; nothing is applied until they approve. On a local
// demo target, approving closes the matching gap so the retest runs against the fixed system.

const KIND: Record<Proposal["kind"], string> = { fix: "Fix", guardrail: "Guardrail" };

const STATUS: Record<Proposal["status"], { tone: Tone; label: string }> = {
  proposed: { tone: "warn", label: "Waiting for you" },
  approved: { tone: "good", label: "Approved" },
  rejected: { tone: "neutral", label: "Rejected" },
};

/** A unified diff, line by line, with added and removed lines marked. */
function Change({ text }: { text: string }) {
  return (
    <pre className="diff">
      {text.split("\n").map((line, i) => (
        <span
          key={i}
          className={
            line.startsWith("+") && !line.startsWith("+++")
              ? "diff-add"
              : line.startsWith("-") && !line.startsWith("---")
                ? "diff-del"
                : line.startsWith("@@")
                  ? "diff-hunk"
                  : undefined
          }
        >
          {line || " "}
        </span>
      ))}
    </pre>
  );
}

interface FixesViewProps {
  api: TestingApi;
  reviewId: string;
  proposals: Proposal[];
  findings: Finding[];
  /** A named architect, before sign-off. */
  canDecide: boolean;
  /** The fixer is drafting now. */
  drafting: boolean;
  onSaved: (body: ReviewBody) => void;
}

export function FixesView({
  api,
  reviewId,
  proposals,
  findings,
  canDecide,
  drafting,
  onSaved,
}: FixesViewProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<string | null>(null);

  const confirmed = findings.filter((f) => f.status === "confirmed");
  const todo = confirmed.filter((f) => !proposals.some((p) => p.finding === f.id));
  const titleOf = (id: string) => findings.find((f) => f.id === id)?.title ?? id;

  async function act(run: () => Promise<ReviewBody>) {
    setBusy(true);
    setError(null);
    try {
      onSaved(await run());
      setRejecting(null);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  function reject(p: Proposal, event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget.elements.namedItem("reason");
    const reason = element instanceof HTMLInputElement ? element.value.trim() : "";
    void act(() => api.decideProposal(reviewId, p.id, { status: "rejected", reason }));
  }

  return (
    <Panel
      title="Fix and prevent"
      note={
        <>
          {drafting
            ? "The fixer is drafting…"
            : proposals.length === 0
              ? canDecide
                ? `${String(confirmed.length)} confirmed ${confirmed.length === 1 ? "finding" : "findings"} to fix`
                : "No changes approved yet."
              : `${String(proposals.length)} proposals, ${String(proposals.filter((p) => p.status === "proposed").length)} waiting for you`}
        </>
      }
      actions={
        canDecide &&
        todo.length > 0 &&
        !drafting && (
          <Button disabled={busy} onClick={() => void act(() => api.draftFixes(reviewId))}>
            Draft fixes for {todo.length === 1 ? "1 finding" : `${String(todo.length)} findings`}
          </Button>
        )
      }
    >
      {error && <ErrorNotice>{error}</ErrorNotice>}
      {proposals.map((p) => (
        <article
          key={p.id}
          className={`proposal proposal-${p.status}`}
          aria-label={`${KIND[p.kind]} ${p.id}`}
        >
          <header className="proposal-head">
            <Badge tone={p.kind === "fix" ? "good" : "accent"}>{KIND[p.kind]}</Badge>
            <span className="threat-title">
              {titleOf(p.finding)} <span className="proposal-id">({p.finding})</span>
            </span>
            <Badge tone={STATUS[p.status].tone}>{STATUS[p.status].label}</Badge>
          </header>
          <p className="proposal-why">{p.explanation}</p>
          <p className="proposal-target">
            {p.kind === "fix" ? <code>{p.target}</code> : `A ${p.target} change`}
          </p>
          <Change text={p.change} />
          {p.applied && (
            <p className="threat-reason">
              {p.applied.ok
                ? `Applied: closed ${p.applied.gap} on the local target.`
                : `Couldn't close ${p.applied.gap}: ${p.applied.error ?? "no answer"}.`}
            </p>
          )}
          {p.reason && <p className="threat-reason">{p.reason}</p>}
          {canDecide && p.status === "proposed" && rejecting !== p.id && (
            <span className="threat-actions">
              <Button
                variant="secondary"
                disabled={busy}
                aria-label={`Approve ${p.id}`}
                onClick={() =>
                  void act(() => api.decideProposal(reviewId, p.id, { status: "approved" }))
                }
              >
                Approve
              </Button>
              <LinkButton
                disabled={busy}
                aria-label={`Reject ${p.id}`}
                onClick={() => {
                  setRejecting(p.id);
                }}
              >
                Reject
              </LinkButton>
            </span>
          )}
          {rejecting === p.id && (
            <form
              className="threat-form"
              aria-label={`Reject ${p.id}`}
              onSubmit={(e) => {
                reject(p, e);
              }}
            >
              <Field label="Why">
                <Input name="reason" required maxLength={500} />
              </Field>
              <Button variant="secondary" type="submit" disabled={busy}>
                Reject
              </Button>
            </form>
          )}
        </article>
      ))}
    </Panel>
  );
}

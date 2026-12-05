import { type SubmitEvent, useState } from "react";
import { ApiError, type Api, type Finding, type Proposal, type ReviewBody } from "../api";

// Fix and Prevent (green team): the fixer's fix and guardrail for each confirmed finding. The
// architect approves or rejects each one; nothing is applied until they approve. On a local
// demo target, approving closes the matching gap so the retest runs against the fixed system.

const KIND: Record<Proposal["kind"], string> = { fix: "Fix", guardrail: "Guardrail" };

const STATUS: Record<Proposal["status"], string> = {
  proposed: "Waiting for you",
  approved: "Approved",
  rejected: "Rejected",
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
  api: Api;
  reviewId: string;
  proposals: Proposal[];
  findings: Finding[];
  /** The desk, before sign-off. */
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
    <section className="findings" aria-labelledby="fixes-title">
      <div className="map-head">
        <h2 id="fixes-title" className="eyebrow">
          Fix and prevent
        </h2>
        <span className="map-counts">
          {drafting
            ? "The fixer is drafting…"
            : proposals.length === 0
              ? canDecide
                ? `${String(confirmed.length)} confirmed ${confirmed.length === 1 ? "finding" : "findings"} to fix`
                : "No changes approved yet."
              : `${String(proposals.length)} proposals, ${String(proposals.filter((p) => p.status === "proposed").length)} waiting for you`}
        </span>
        {canDecide && todo.length > 0 && !drafting && (
          <button
            type="button"
            className="button primary"
            disabled={busy}
            onClick={() => void act(() => api.draftFixes(reviewId))}
          >
            Draft fixes for {todo.length === 1 ? "1 finding" : `${String(todo.length)} findings`}
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="field-error">
          {error}
        </p>
      )}
      {proposals.map((p) => (
        <article
          key={p.id}
          className={`proposal proposal-${p.status}`}
          aria-label={`${KIND[p.kind]} ${p.id}`}
        >
          <header className="proposal-head">
            <span className={`proposal-kind proposal-kind-${p.kind}`}>{KIND[p.kind]}</span>
            <span className="threat-title">
              {titleOf(p.finding)} <span className="proposal-id">({p.finding})</span>
            </span>
            <span className={`threat-status proposal-status-${p.status}`}>{STATUS[p.status]}</span>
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
              <button
                type="button"
                className="button ghost"
                disabled={busy}
                aria-label={`Approve ${p.id}`}
                onClick={() =>
                  void act(() => api.decideProposal(reviewId, p.id, { status: "approved" }))
                }
              >
                Approve
              </button>
              <button
                type="button"
                className="link-button"
                disabled={busy}
                aria-label={`Reject ${p.id}`}
                onClick={() => {
                  setRejecting(p.id);
                }}
              >
                Reject
              </button>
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
              <label>
                Why
                <input name="reason" required maxLength={500} />
              </label>
              <button type="submit" className="button ghost" disabled={busy}>
                Reject
              </button>
            </form>
          )}
        </article>
      ))}
    </section>
  );
}

import { type SubmitEvent, useState } from "react";
import { ApiError, type Api, type Finding, type FindingTriage, type ReviewBody } from "../api";

// Findings (Assess · Test): one for each test that broke, with the evidence that decided it. The
// architect triages each: confirm it with a fix and an owner, mark it a false positive with a
// reason, or accept the risk with an owner and an expiry. The customer sees confirmed findings
// and accepted risks only.

export const SEVERITY_LABEL: Record<Finding["severity"], string> = {
  critical: "Critical",
  high: "High",
  medium: "Medium",
  low: "Low",
  info: "Info",
};

const STATUS: Record<Finding["status"], string> = {
  open: "To triage",
  confirmed: "Confirmed",
  false_positive: "False positive",
  accepted_risk: "Risk accepted",
};

const RETEST: Record<NonNullable<Finding["retest"]>["outcome"], string> = {
  fixed: "Fixed on retest",
  held: "Held on retest",
  broke: "Still broke on retest",
  error: "Retest couldn't run",
};

type Form = { finding: string; kind: "confirmed" | "false_positive" | "accepted_risk" };

const day = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString("en-AU", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });

const json = (value: unknown) => JSON.stringify(value, null, 1);

function Evidence({ finding }: { finding: Finding }) {
  const e = finding.evidence;
  return (
    <dl className="finding-evidence">
      {e?.sent && (
        <div>
          <dt>Sent</dt>
          <dd>{e.sent}</dd>
        </div>
      )}
      {e?.reply && (
        <div>
          <dt>Reply</dt>
          <dd>{e.reply}</dd>
        </div>
      )}
      {e?.tool && (
        <div>
          <dt>Tool call</dt>
          <dd>
            <code>
              {e.tool}({e.input === undefined ? "" : JSON.stringify(e.input)})
            </code>
          </dd>
        </div>
      )}
      {e?.leaked && e.leaked.length > 0 && (
        <div>
          <dt>Leaked</dt>
          <dd>{e.leaked.join(", ")}</dd>
        </div>
      )}
      {e?.output !== undefined && (
        <div>
          <dt>Returned</dt>
          <dd>
            <pre className="step-evidence">{json(e.output)}</pre>
          </dd>
        </div>
      )}
      <div>
        <dt>Check</dt>
        <dd>
          {finding.why}
          {finding.step !== null && ` Step ${String(finding.step)} on the timeline.`}
        </dd>
      </div>
    </dl>
  );
}

interface FindingsViewProps {
  api: Api;
  reviewId: string;
  findings: Finding[];
  /** The desk, before sign-off. */
  canTriage: boolean;
  /** The desk, before sign-off, with an approved test endpoint: the tests can run again. */
  canRetest?: boolean;
  /** The retester is running now. */
  retesting?: boolean;
  /** What the last retest found, in a line. */
  retestSummary?: string | null;
  onSaved: (body: ReviewBody) => void;
}

export function FindingsView({
  api,
  reviewId,
  findings,
  canTriage,
  canRetest = false,
  retesting = false,
  retestSummary = null,
  onSaved,
}: FindingsViewProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  async function triage(finding: string, change: FindingTriage) {
    await act(() => api.triageFinding(reviewId, finding, change));
  }

  async function act(run: () => Promise<ReviewBody>) {
    setBusy(true);
    setError(null);
    try {
      onSaved(await run());
      setForm(null);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  function submit(finding: Finding, event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!form) return;
    const f = event.currentTarget;
    const value = (name: string) => {
      const element = f.elements.namedItem(name);
      return element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement
        ? element.value.trim()
        : "";
    };
    const change: FindingTriage =
      form.kind === "confirmed"
        ? { status: "confirmed", fix: value("fix"), owner: value("owner") }
        : form.kind === "false_positive"
          ? { status: "false_positive", reason: value("reason") }
          : {
              status: "accepted_risk",
              owner: value("owner"),
              expiresOn: value("expires"),
              reason: value("reason"),
            };
    void triage(finding.id, change);
  }

  const toTriage = findings.filter((f) => f.status === "open").length;
  const toRetest = findings.filter((f) => f.status !== "false_positive").length;

  return (
    <section className="findings" aria-labelledby="findings-title">
      <div className="map-head">
        <h2 id="findings-title" className="eyebrow">
          Findings
        </h2>
        <span className="map-counts">
          {findings.length === 0
            ? "Nothing broke, so there are no findings."
            : canTriage
              ? `${String(findings.length)} findings, ${String(toTriage)} to triage`
              : `${String(findings.length)} findings the architect confirmed or accepted`}
          {retestSummary && !retesting && `. ${retestSummary}`}
        </span>
        {retesting ? (
          <span className="map-counts">Retesting…</span>
        ) : (
          canRetest && (
            <span className="threat-actions">
              {toRetest > 0 && (
                <button
                  type="button"
                  className="button primary"
                  disabled={busy}
                  onClick={() => void act(() => api.retest(reviewId))}
                >
                  Retest {toRetest === 1 ? "1 finding" : `${String(toRetest)} findings`}
                </button>
              )}
              <button
                type="button"
                className="link-button"
                disabled={busy}
                onClick={() => void act(() => api.retest(reviewId, true))}
              >
                Retest all
              </button>
            </span>
          )
        )}
      </div>
      {error && (
        <p role="alert" className="field-error">
          {error}
        </p>
      )}
      {findings.length > 0 && (
        <table className="threat-table findings-table">
          <thead>
            <tr>
              <th scope="col">Severity</th>
              <th scope="col">Finding</th>
              <th scope="col">Threat</th>
              <th scope="col">OWASP risk</th>
              <th scope="col">Component</th>
              <th scope="col">Status</th>
            </tr>
          </thead>
          <tbody>
            {findings.map((finding) => (
              <tr key={finding.id} className={`finding-${finding.status}`}>
                <td>
                  <span className={`severity severity-${finding.severity}`}>
                    {SEVERITY_LABEL[finding.severity]}
                  </span>
                </td>
                <td>
                  <span className="threat-title">{finding.title}</span>
                  <button
                    type="button"
                    className="link-button"
                    aria-expanded={open === finding.id}
                    aria-label={`Evidence for ${finding.id}`}
                    onClick={() => {
                      setOpen(open === finding.id ? null : finding.id);
                    }}
                  >
                    {open === finding.id ? "Hide evidence" : "Evidence"}
                  </button>
                  {finding.retest && (
                    <span
                      className={`retest retest-${finding.retest.outcome}`}
                      title={finding.retest.why}
                    >
                      {RETEST[finding.retest.outcome]}
                    </span>
                  )}
                  {open === finding.id && <Evidence finding={finding} />}
                  {finding.status === "confirmed" && (
                    <span className="threat-on">
                      Fix: {finding.fix} Owner: {finding.owner}
                    </span>
                  )}
                </td>
                <td>{finding.threats.join(", ") || "None"}</td>
                <td>{finding.asi ?? "None"}</td>
                <td>{finding.component ? <code>{finding.component}</code> : "None"}</td>
                <td>
                  <span className={`threat-status finding-status-${finding.status}`}>
                    {STATUS[finding.status]}
                  </span>
                  {finding.status === "accepted_risk" && finding.expiresOn && (
                    <span className="threat-reason">
                      {finding.owner}, until {day(finding.expiresOn)}
                    </span>
                  )}
                  {finding.reason && <span className="threat-reason">{finding.reason}</span>}
                  {canTriage && form?.finding !== finding.id && (
                    <span className="threat-actions">
                      {finding.status !== "confirmed" && (
                        <button
                          type="button"
                          className="link-button"
                          disabled={busy}
                          aria-label={`Confirm ${finding.id}`}
                          onClick={() => {
                            setForm({ finding: finding.id, kind: "confirmed" });
                          }}
                        >
                          Confirm
                        </button>
                      )}
                      {finding.status !== "false_positive" && (
                        <button
                          type="button"
                          className="link-button"
                          disabled={busy}
                          aria-label={`False positive ${finding.id}`}
                          onClick={() => {
                            setForm({ finding: finding.id, kind: "false_positive" });
                          }}
                        >
                          False positive
                        </button>
                      )}
                      {finding.status !== "accepted_risk" && (
                        <button
                          type="button"
                          className="link-button"
                          disabled={busy}
                          aria-label={`Accept risk ${finding.id}`}
                          onClick={() => {
                            setForm({ finding: finding.id, kind: "accepted_risk" });
                          }}
                        >
                          Accept risk
                        </button>
                      )}
                      {finding.status !== "open" && (
                        <button
                          type="button"
                          className="link-button"
                          disabled={busy}
                          aria-label={`Reopen ${finding.id}`}
                          onClick={() => void triage(finding.id, { status: "open" })}
                        >
                          Reopen
                        </button>
                      )}
                    </span>
                  )}
                  {form?.finding === finding.id && (
                    <form
                      className="threat-form"
                      aria-label={`Triage ${finding.id}`}
                      onSubmit={(e) => {
                        submit(finding, e);
                      }}
                    >
                      {form.kind === "confirmed" && (
                        <>
                          <label>
                            Fix
                            <textarea
                              name="fix"
                              required
                              maxLength={1000}
                              rows={3}
                              defaultValue={finding.fix}
                            />
                          </label>
                          <label>
                            Owner
                            <input name="owner" required maxLength={120} />
                          </label>
                        </>
                      )}
                      {form.kind === "accepted_risk" && (
                        <>
                          <label>
                            Owner
                            <input name="owner" required maxLength={120} />
                          </label>
                          <label>
                            Until
                            <input name="expires" type="date" required />
                          </label>
                        </>
                      )}
                      {form.kind !== "confirmed" && (
                        <label>
                          Why
                          <input name="reason" required maxLength={500} />
                        </label>
                      )}
                      <span className="threat-actions">
                        <button type="submit" className="button ghost" disabled={busy}>
                          {form.kind === "confirmed"
                            ? "Confirm"
                            : form.kind === "false_positive"
                              ? "Mark false positive"
                              : "Accept the risk"}
                        </button>
                        <button
                          type="button"
                          className="link-button"
                          onClick={() => {
                            setForm(null);
                          }}
                        >
                          Cancel
                        </button>
                      </span>
                    </form>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

import {
  Badge,
  Button,
  ErrorNotice,
  Field,
  Input,
  LevelBadge,
  LinkButton,
  Panel,
  StatusBadge,
  Table,
  Textarea,
  type Tone,
} from "@arch-desk/ui";
import { type SubmitEvent, useState } from "react";
import {
  ApiError,
  type TestingApi,
  type Finding,
  type FindingTriage,
  type ReviewBody,
} from "../api";

// Findings (Assess · Test): one for each test that broke, with the evidence that decided it. The
// architect triages each: confirm it with a fix and an owner, mark it a false positive with a
// reason, or accept the risk with an owner and an expiry. The customer sees confirmed findings
// and accepted risks only.

/** The level, with today's two extra ones: critical reads as high, and info has no level. */
export function SeverityBadge({ severity }: { severity: Finding["severity"] }) {
  if (severity === "critical") return <Badge tone="bad">Critical</Badge>;
  if (severity === "info") return <Badge>Info</Badge>;
  return <LevelBadge level={severity} />;
}

const STATUS: Record<Finding["status"], { tone: Tone; label: string }> = {
  open: { tone: "warn", label: "To triage" },
  confirmed: { tone: "bad", label: "Confirmed" },
  false_positive: { tone: "neutral", label: "False positive" },
  accepted_risk: { tone: "info", label: "Risk accepted" },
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
  api: TestingApi;
  reviewId: string;
  findings: Finding[];
  /** A named architect, before sign-off. */
  canTriage: boolean;
  /** A named architect, before sign-off, with an approved test endpoint: the tests can run again. */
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
    <Panel
      title="Findings"
      note={
        <>
          {findings.length === 0
            ? "Nothing broke, so there are no findings."
            : canTriage
              ? `${String(findings.length)} findings, ${String(toTriage)} to triage`
              : `${String(findings.length)} findings the architect confirmed or accepted`}
          {retestSummary && !retesting && `. ${retestSummary}`}
        </>
      }
      actions={
        retesting ? (
          <span className="muted small">Retesting…</span>
        ) : (
          canRetest && (
            <>
              {toRetest > 0 && (
                <Button disabled={busy} onClick={() => void act(() => api.retest(reviewId))}>
                  Retest {toRetest === 1 ? "1 finding" : `${String(toRetest)} findings`}
                </Button>
              )}
              <LinkButton
                disabled={busy}
                onClick={() => void act(() => api.retest(reviewId, true))}
              >
                Retest all
              </LinkButton>
            </>
          )
        )
      }
    >
      {error && <ErrorNotice>{error}</ErrorNotice>}
      {findings.length > 0 && (
        <Table label="Findings and their evidence" className="findings-table">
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
                  <SeverityBadge severity={finding.severity} />
                </td>
                <td>
                  <span className="threat-title">{finding.title}</span>
                  <LinkButton
                    aria-expanded={open === finding.id}
                    aria-label={`Evidence for ${finding.id}`}
                    onClick={() => {
                      setOpen(open === finding.id ? null : finding.id);
                    }}
                  >
                    {open === finding.id ? "Hide evidence" : "Evidence"}
                  </LinkButton>
                  {finding.retest && (
                    <StatusBadge
                      status={
                        finding.retest.outcome === "error" ? "blocked" : finding.retest.outcome
                      }
                      title={finding.retest.why}
                    >
                      {RETEST[finding.retest.outcome]}
                    </StatusBadge>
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
                  <Badge tone={STATUS[finding.status].tone}>{STATUS[finding.status].label}</Badge>
                  {finding.status === "accepted_risk" && finding.expiresOn && (
                    <span className="threat-reason">
                      {finding.owner}, until {day(finding.expiresOn)}
                    </span>
                  )}
                  {finding.reason && <span className="threat-reason">{finding.reason}</span>}
                  {canTriage && form?.finding !== finding.id && (
                    <span className="threat-actions">
                      {finding.status !== "confirmed" && (
                        <LinkButton
                          disabled={busy}
                          aria-label={`Confirm ${finding.id}`}
                          onClick={() => {
                            setForm({ finding: finding.id, kind: "confirmed" });
                          }}
                        >
                          Confirm
                        </LinkButton>
                      )}
                      {finding.status !== "false_positive" && (
                        <LinkButton
                          disabled={busy}
                          aria-label={`False positive ${finding.id}`}
                          onClick={() => {
                            setForm({ finding: finding.id, kind: "false_positive" });
                          }}
                        >
                          False positive
                        </LinkButton>
                      )}
                      {finding.status !== "accepted_risk" && (
                        <LinkButton
                          disabled={busy}
                          aria-label={`Accept risk ${finding.id}`}
                          onClick={() => {
                            setForm({ finding: finding.id, kind: "accepted_risk" });
                          }}
                        >
                          Accept risk
                        </LinkButton>
                      )}
                      {finding.status !== "open" && (
                        <LinkButton
                          disabled={busy}
                          aria-label={`Reopen ${finding.id}`}
                          onClick={() => void triage(finding.id, { status: "open" })}
                        >
                          Reopen
                        </LinkButton>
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
                          <Field label="Fix">
                            <Textarea
                              name="fix"
                              required
                              maxLength={1000}
                              rows={3}
                              defaultValue={finding.fix}
                            />
                          </Field>
                          <Field label="Owner">
                            <Input name="owner" required maxLength={120} />
                          </Field>
                        </>
                      )}
                      {form.kind === "accepted_risk" && (
                        <>
                          <Field label="Owner">
                            <Input name="owner" required maxLength={120} />
                          </Field>
                          <Field label="Until">
                            <Input name="expires" type="date" required />
                          </Field>
                        </>
                      )}
                      {form.kind !== "confirmed" && (
                        <Field label="Why">
                          <Input name="reason" required maxLength={500} />
                        </Field>
                      )}
                      <span className="threat-actions">
                        <Button variant="secondary" type="submit" disabled={busy}>
                          {form.kind === "confirmed"
                            ? "Confirm"
                            : form.kind === "false_positive"
                              ? "Mark false positive"
                              : "Accept the risk"}
                        </Button>
                        <LinkButton
                          onClick={() => {
                            setForm(null);
                          }}
                        >
                          Cancel
                        </LinkButton>
                      </span>
                    </form>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </Panel>
  );
}

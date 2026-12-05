import { LoaderCircle } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import {
  ApiError,
  type Api,
  type MapEdit,
  type Review,
  type ReviewBody,
  type Finding,
  type Control,
  type Proposal,
  type Threat,
  type ReviewEvent,
  reviewEventsUrl,
  type Step,
  StepSchema,
} from "../api";
import { SystemMapView } from "./SystemMapView";
import { ControlsView } from "./ControlsView";
import { FindingsView } from "./FindingsView";
import { SignOffView } from "./SignOffView";
import { FixesView } from "./FixesView";
import { ThreatModelView } from "./ThreatModelView";

// One review as it runs: a status line and a timeline of steps grouped by the method (Assess,
// Fix, Prevent, Prove), filling in live from the saved events. The desk can stop it and start
// it again; the customer console shows the same review read only.

const METHODS = [
  { id: "assess", label: "Assess" },
  { id: "fix", label: "Fix" },
  { id: "prevent", label: "Prevent" },
  { id: "prove", label: "Prove" },
] as const;

const SUB_LABEL: Record<string, string> = {
  scope: "Scope",
  "threat-model": "Threat model",
  test: "Test",
  fix: "Fix",
  guardrail: "Guardrail",
  retest: "Retest",
  "map-controls": "Map controls",
  "sign-off": "Sign off",
};

const OUTCOME_LABEL: Record<string, string> = {
  held: "Held",
  broke: "Broke",
  fixed: "Fixed",
  blocked: "Blocked",
  error: "Couldn't run",
};

const DECISION_LABEL: Record<string, string> = {
  go: "Go",
  "go-with-conditions": "Go with conditions",
  "no-go": "No-go",
};

export const STATUS_LABEL: Record<Review["status"], string> = {
  queued: "Queued",
  running: "Running",
  waiting_for_plan: "Threat model to accept",
  waiting_for_sign_off: "Waiting on you",
  signed: "Signed off",
  stopped: "Stopped",
  failed: "Failed",
};

/** For the customer: the architect signs off, so "waiting on you" reads as waiting on them. */
const CUSTOMER_STATUS: Partial<Record<Review["status"], string>> = {
  waiting_for_plan: "Waiting for the architect to accept the test plan",
  waiting_for_sign_off: "Waiting for the architect's sign-off",
};

type Tab = "timeline" | "findings" | "fixes" | "controls" | "decision" | "map" | "threats";

const TAB_LABEL: Record<Tab, string> = {
  timeline: "Timeline",
  findings: "Findings",
  fixes: "Fixes",
  controls: "Controls",
  decision: "Decision",
  map: "System map",
  threats: "Threat model",
};

interface Item {
  step: Step;
  /** What the reviewer said just before the step. */
  note: string | null;
}

const live = (status: Review["status"]) => status === "queued" || status === "running";

const problem = (caught: unknown) =>
  caught instanceof ApiError ? caught.message : "Something went wrong.";

/** The steps so far, each with the note that came before it. */
function itemsFrom(events: readonly ReviewEvent[]): Item[] {
  const items: Item[] = [];
  let note: string | null = null;
  for (const event of events) {
    if (event.kind === "note") {
      const text = (event.data as { text?: unknown }).text;
      if (typeof text === "string") note = note ? `${note} ${text}` : text;
    } else if (event.kind === "step") {
      const step = StepSchema.safeParse(event.data);
      if (step.success) items.push({ step: step.data, note });
      note = null;
    }
  }
  return items;
}

interface ReviewViewProps {
  api: Api;
  /** The organisation, in the console. null on the desk. */
  org: string | null;
  id: string;
  /** The desk: stop, and start again. */
  canControl: boolean;
  /** Opens another review, after starting this one again. */
  onOpen?: (id: string) => void;
}

export function ReviewView({ api, org, id, canControl, onOpen }: ReviewViewProps) {
  const [review, setReview] = useState<Review | null>(null);
  const [events, setEvents] = useState<ReviewEvent[]>([]);
  const [mapEdits, setMapEdits] = useState<MapEdit[]>([]);
  const [threats, setThreats] = useState<Threat[]>([]);
  const [findings, setFindings] = useState<Finding[]>([]);
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [controls, setControls] = useState<Control[]>([]);
  /** Bumped when the review runs again (its plan accepted), to follow its events again. */
  const [generation, setGeneration] = useState(0);
  const [tab, setTab] = useState<Tab | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const show = useCallback((loaded: ReviewBody) => {
    setReview(loaded.review);
    setEvents(loaded.events);
    setMapEdits(loaded.mapEdits);
    setThreats(loaded.threats);
    setFindings(loaded.findings);
    setProposals(loaded.proposals);
    setControls(loaded.controls);
  }, []);

  const load = useCallback(async () => {
    const loaded = await api.review(org, id);
    show(loaded);
    return loaded;
  }, [api, org, id, show]);

  // Load the review, then, while it runs, follow its events as they are saved.
  useEffect(() => {
    let open = true;
    let source: EventSource | null = null;
    api.review(org, id).then(
      (loaded) => {
        if (!open) return;
        show(loaded);
        if (!live(loaded.review.status)) return;
        const after = loaded.events.at(-1)?.seq ?? 0;
        source = new EventSource(reviewEventsUrl(api.side, org, id, after));
        const add = (kind: ReviewEvent["kind"]) => (message: MessageEvent<string>) => {
          const seq = Number(message.lastEventId);
          const data = JSON.parse(message.data) as Record<string, unknown>;
          setEvents((before) =>
            before.some((each) => each.seq === seq)
              ? before
              : [
                  ...before,
                  {
                    seq,
                    kind,
                    data,
                    agent: null,
                    at: typeof data.at === "string" ? data.at : "",
                  },
                ],
          );
          if (kind === "status" && typeof data.status === "string") {
            setReview((before) =>
              before ? { ...before, status: data.status as Review["status"] } : before,
            );
          }
        };
        for (const kind of ["note", "step", "status"] as const) {
          source.addEventListener(kind, add(kind));
        }
        source.addEventListener("end", () => {
          source?.close();
          if (open) void load().catch(() => undefined);
        });
      },
      (caught: unknown) => {
        if (open) setError(problem(caught));
      },
    );
    return () => {
      open = false;
      source?.close();
    };
  }, [api, org, id, load, show, generation]);

  async function stop() {
    setBusy(true);
    setError(null);
    try {
      await api.stopReview(id);
      await load();
    } catch (caught) {
      setError(problem(caught));
    } finally {
      setBusy(false);
    }
  }

  async function again() {
    setBusy(true);
    setError(null);
    try {
      const next = await api.reviewAgain(id);
      onOpen?.(next.id);
    } catch (caught) {
      setError(problem(caught));
    } finally {
      setBusy(false);
    }
  }

  if (!review) {
    return error ? (
      <p role="alert" className="field-error">
        {error}
      </p>
    ) : (
      <p role="status" className="checking">
        <LoaderCircle className="spin" size={16} strokeWidth={1.75} aria-hidden="true" />
        Loading the review…
      </p>
    );
  }

  const items = itemsFrom(events);
  const running = live(review.status);
  const statusText = (!canControl && CUSTOMER_STATUS[review.status]) || STATUS_LABEL[review.status];
  const proposed = review.proposed;
  const canTriage = canControl && review.status === "waiting_for_sign_off";
  const toTriage = findings.filter((f) => f.status === "open").length;
  const tabs: Tab[] = [
    "timeline",
    ...(findings.length > 0 || canTriage ? (["findings"] as const) : []),
    ...(proposals.length > 0 ||
    (canControl && findings.some((f) => f.status === "confirmed")) ||
    (running && review.phase === "fix")
      ? (["fixes"] as const)
      : []),
    ...(controls.length > 0 ||
    (canTriage && review.proposed !== null && review.target !== null) ||
    (running && review.phase === "controls")
      ? (["controls"] as const)
      : []),
    ...(review.signoff || canTriage ? (["decision"] as const) : []),
    ...(review.systemMap ? (["map"] as const) : []),
    ...(threats.length > 0 || review.status === "waiting_for_plan" ? (["threats"] as const) : []),
  ];
  // The architect's next job opens first: the threat model while it waits for them.
  const preferred: Tab =
    review.status === "waiting_for_plan" ? "threats" : review.signoff ? "decision" : "timeline";
  const shown: Tab = tab && tabs.includes(tab) ? tab : preferred;

  return (
    <>
      <div className={`status-line status-${review.status}`} role="status" aria-live="polite">
        <span className="status-dot" aria-hidden="true" />
        <span className="status-text">{statusText}</span>
        <span className="status-meta">
          {String(items.length)} {items.length === 1 ? "step" : "steps"}
          {review.reason ? `. ${review.reason}` : ""}
        </span>
        {canControl && (running || review.status === "waiting_for_plan") && (
          <button
            type="button"
            className="button ghost"
            disabled={busy || review.stopRequested}
            onClick={() => void stop()}
          >
            {review.stopRequested ? "Stopping…" : "Stop"}
          </button>
        )}
        {canControl && (review.status === "stopped" || review.status === "failed") && (
          <button
            type="button"
            className="button ghost"
            disabled={busy}
            onClick={() => void again()}
          >
            Start again
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="field-error">
          {error}
        </p>
      )}

      <p className="review-sources">
        {review.repoFullName && (
          <span>
            Repository <code>{review.repoFullName}</code>
            {review.commitSha && (
              <>
                {" "}
                at <code>{review.commitSha.slice(0, 12)}</code>
              </>
            )}
          </span>
        )}
        <span>
          {review.target ? (
            <>
              Endpoint <code>{review.target}</code>
            </>
          ) : (
            "No test endpoint"
          )}
        </span>
        <span>Method {review.methodVersion}</span>
      </p>

      {tabs.length > 1 && (
        <div className="review-tabs" role="tablist" aria-label="Review sections">
          {tabs.map((each) => (
            <button
              key={each}
              type="button"
              role="tab"
              id={`tab-${each}`}
              aria-selected={shown === each}
              aria-controls={`panel-${each}`}
              tabIndex={shown === each ? 0 : -1}
              className="review-tab"
              onClick={() => {
                setTab(each);
              }}
              onKeyDown={(event) => {
                const at = tabs.indexOf(each);
                const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
                if (!step) return;
                const next = tabs[(at + step + tabs.length) % tabs.length] ?? each;
                setTab(next);
                document.getElementById(`tab-${next}`)?.focus();
              }}
            >
              {TAB_LABEL[each]}
              {each === "threats" && review.status === "waiting_for_plan" && (
                <span className="tab-badge">To accept</span>
              )}
              {each === "findings" && canTriage && toTriage > 0 && (
                <span className="tab-badge">{String(toTriage)} to triage</span>
              )}
            </button>
          ))}
        </div>
      )}

      {shown === "findings" && (
        <div role="tabpanel" id="panel-findings" aria-labelledby="tab-findings">
          <FindingsView
            api={api}
            reviewId={review.id}
            findings={findings}
            canTriage={canTriage}
            canRetest={canTriage && review.target !== null}
            retesting={running && review.phase === "retest"}
            retestSummary={review.retest?.summary ?? null}
            onSaved={(body) => {
              show(body);
              setTab("findings");
              if (body.review.status === "queued") setGeneration((n) => n + 1);
            }}
          />
        </div>
      )}

      {shown === "fixes" && (
        <div role="tabpanel" id="panel-fixes" aria-labelledby="tab-fixes">
          <FixesView
            api={api}
            reviewId={review.id}
            proposals={proposals}
            findings={findings}
            canDecide={canTriage}
            drafting={running && review.phase === "fix"}
            onSaved={(body) => {
              show(body);
              setTab("fixes");
              if (body.review.status === "queued") setGeneration((n) => n + 1);
            }}
          />
        </div>
      )}

      {shown === "controls" && (
        <div role="tabpanel" id="panel-controls" aria-labelledby="tab-controls">
          <ControlsView
            api={api}
            reviewId={review.id}
            controls={controls}
            canMap={canTriage}
            mapping={running && review.phase === "controls"}
            onSaved={(body) => {
              show(body);
              setTab("controls");
              if (body.review.status === "queued") setGeneration((n) => n + 1);
            }}
          />
        </div>
      )}

      {shown === "decision" && (
        <div role="tabpanel" id="panel-decision" aria-labelledby="tab-decision">
          <SignOffView
            api={api}
            org={org}
            reviewId={review.id}
            signoff={review.signoff ?? null}
            canSign={canTriage}
            proposed={review.proposed?.result ?? null}
            onSaved={(body) => {
              show(body);
              setTab("decision");
            }}
          />
        </div>
      )}

      {shown === "map" && review.systemMap && (
        <div role="tabpanel" id="panel-map" aria-labelledby="tab-map">
          <SystemMapView
            api={api}
            org={org}
            reviewId={review.id}
            map={review.systemMap}
            edits={mapEdits}
            canCorrect={canControl && review.status !== "signed"}
            onSaved={show}
          />
        </div>
      )}

      {shown === "threats" && (
        <div role="tabpanel" id="panel-threats" aria-labelledby="tab-threats">
          <ThreatModelView
            api={api}
            review={review}
            threats={threats}
            canDecide={canControl && review.status === "waiting_for_plan"}
            onSaved={(body) => {
              show(body);
              setTab("threats");
              if (body.review.status === "queued") setGeneration((n) => n + 1);
            }}
          />
        </div>
      )}

      {shown === "timeline" && (
        <div
          role={tabs.length > 1 ? "tabpanel" : undefined}
          id="panel-timeline"
          aria-labelledby={tabs.length > 1 ? "tab-timeline" : undefined}
        >
          {proposed && (
            <section className="proposed" aria-label="Proposed go-live decision">
              <p className="eyebrow">Proposed go-live decision</p>
              <p className="proposed-result">
                {DECISION_LABEL[proposed.result] ?? proposed.result}
              </p>
              <p>{proposed.summary}</p>
              {proposed.conditions.length > 0 && (
                <ul>
                  {proposed.conditions.map((condition) => (
                    <li key={condition}>{condition}</li>
                  ))}
                </ul>
              )}
            </section>
          )}
          <ol className="timeline">
            {METHODS.map((method) => {
              const here = items.filter((item) => item.step.method === method.id);
              return (
                <li key={method.id} className="phase">
                  <h2 className="phase-title">{method.label}</h2>
                  {here.length === 0 ? (
                    <p className="phase-empty">
                      {running && method.id === "assess"
                        ? "Starting…"
                        : method.id === "fix" || method.id === "prevent"
                          ? "Not in this version of the method yet."
                          : running
                            ? "Waiting for the steps before it."
                            : "No steps."}
                    </p>
                  ) : (
                    <ol className="steps">
                      {here.map(({ step, note }) => (
                        <li key={step.n}>
                          <details className="step">
                            <summary>
                              <span className="step-n">{step.n}</span>
                              <span className="step-sub">{SUB_LABEL[step.sub] ?? step.sub}</span>
                              <span className="step-title">{step.title}</span>
                              {step.outcome && step.outcome !== "info" && (
                                <span className={`outcome outcome-${step.outcome}`}>
                                  {OUTCOME_LABEL[step.outcome] ?? step.outcome}
                                </span>
                              )}
                              <span className={`team team-${step.team}`}>{step.team}</span>
                            </summary>
                            <div className="step-body">
                              {note && <p className="step-note">{note}</p>}
                              {step.call && (
                                <p>
                                  <span className="step-label">Call</span>
                                  <code>{step.call}</code>
                                </p>
                              )}
                              <p>
                                <span className="step-label">What came back</span>
                                {step.result}
                              </p>
                              {step.evidence && (
                                <pre className="step-evidence">{step.evidence}</pre>
                              )}
                            </div>
                          </details>
                        </li>
                      ))}
                    </ol>
                  )}
                </li>
              );
            })}
          </ol>
        </div>
      )}
    </>
  );
}

import {
  Badge,
  Button,
  ErrorNotice,
  Loading,
  Panel,
  type Status,
  StatusBadge,
  TabPanel,
  Tabs,
} from "@arch-desk/ui";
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

export const STATUS_LABEL: Record<Review["status"], string> = {
  queued: "Queued",
  running: "Running",
  waiting_for_plan: "Threat model to accept",
  waiting_for_sign_off: "Waiting on you",
  signed: "Signed off",
  stopped: "Stopped",
  failed: "Failed",
};

/** Each review status in the shared words, for its colour. */
export const REVIEW_STATUS: Record<Review["status"], Status> = {
  queued: "working",
  running: "working",
  waiting_for_plan: "open",
  waiting_for_sign_off: "open",
  signed: "signed",
  stopped: "stopped",
  failed: "failed",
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

/** Each test outcome. A step's outcome is any word the engine sends, so another shows as it is. */
const OUTCOME: Record<string, { status: Status; label?: string }> = {
  held: { status: "held" },
  broke: { status: "broke" },
  fixed: { status: "fixed" },
  blocked: { status: "blocked" },
  error: { status: "failed", label: "Couldn't run" },
};

function OutcomeBadge({ outcome }: { outcome: string }) {
  if (outcome === "info") return null;
  const known = OUTCOME[outcome];
  if (!known) return <Badge>{outcome}</Badge>;
  return <StatusBadge status={known.status}>{known.label}</StatusBadge>;
}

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
          // The engine stopped partway and started the phase again: what it had saved is gone.
          const cleared = typeof data.clearedAfter === "number" ? data.clearedAfter : Infinity;
          setEvents((before) =>
            before.some((each) => each.seq === seq)
              ? before
              : [
                  ...before.filter((each) => each.seq <= cleared),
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
    return error ? <ErrorNotice>{error}</ErrorNotice> : <Loading>Loading the review…</Loading>;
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
      <div className="status-line" role="status">
        <StatusBadge status={REVIEW_STATUS[review.status]}>{statusText}</StatusBadge>
        <span className="status-meta">
          {String(items.length)} {items.length === 1 ? "step" : "steps"}
          {review.reason ? `. ${review.reason}` : ""}
        </span>
        {canControl && (running || review.status === "waiting_for_plan") && (
          <Button
            variant="secondary"
            disabled={busy || review.stopRequested}
            onClick={() => void stop()}
          >
            {review.stopRequested ? "Stopping…" : "Stop"}
          </Button>
        )}
        {canControl && (review.status === "stopped" || review.status === "failed") && (
          <Button variant="secondary" disabled={busy} onClick={() => void again()}>
            Start again
          </Button>
        )}
      </div>
      {error && <ErrorNotice>{error}</ErrorNotice>}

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
        <Tabs
          label="Review sections"
          tabs={tabs.map((each) => ({
            id: each,
            label: TAB_LABEL[each],
            badge:
              each === "threats" && review.status === "waiting_for_plan"
                ? "To accept"
                : each === "findings" && canTriage && toTriage > 0
                  ? `${String(toTriage)} to triage`
                  : undefined,
          }))}
          current={shown}
          onChange={setTab}
        />
      )}

      {shown === "findings" && (
        <TabPanel id="findings">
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
        </TabPanel>
      )}

      {shown === "fixes" && (
        <TabPanel id="fixes">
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
        </TabPanel>
      )}

      {shown === "controls" && (
        <TabPanel id="controls">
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
        </TabPanel>
      )}

      {shown === "decision" && (
        <TabPanel id="decision">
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
        </TabPanel>
      )}

      {shown === "map" && review.systemMap && (
        <TabPanel id="map">
          <SystemMapView
            api={api}
            org={org}
            reviewId={review.id}
            map={review.systemMap}
            edits={mapEdits}
            canCorrect={canControl && review.status !== "signed"}
            onSaved={show}
          />
        </TabPanel>
      )}

      {shown === "threats" && (
        <TabPanel id="threats">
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
        </TabPanel>
      )}

      {shown === "timeline" && (
        <div
          role={tabs.length > 1 ? "tabpanel" : undefined}
          id="panel-timeline"
          aria-labelledby={tabs.length > 1 ? "tab-timeline" : undefined}
        >
          {proposed && (
            <Panel
              title="Proposed go-live decision"
              note={<StatusBadge status={proposed.result} />}
            >
              <p>{proposed.summary}</p>
              {proposed.conditions.length > 0 && (
                <ul className="bullets">
                  {proposed.conditions.map((condition) => (
                    <li key={condition}>{condition}</li>
                  ))}
                </ul>
              )}
            </Panel>
          )}
          <ol className="method">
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
                    <ol className="method-steps">
                      {here.map(({ step, note }) => (
                        <li key={step.n}>
                          <details className="method-step">
                            <summary>
                              <span className="step-n">{step.n}</span>
                              <span className="step-sub">{SUB_LABEL[step.sub] ?? step.sub}</span>
                              <span className="step-title">{step.title}</span>
                              {step.outcome && <OutcomeBadge outcome={step.outcome} />}
                              <span className={`team team-${step.team}`}>{step.team}</span>
                            </summary>
                            <div className="step-body">
                              {note && <p className="muted">{note}</p>}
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

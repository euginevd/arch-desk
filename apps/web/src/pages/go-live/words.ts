import type { Level, Status, Tone } from "@arch-desk/ui";
import type {
  GoLiveFinding,
  GoLivePageBody,
  GoLiveResult,
  GoLiveReviewStatus,
  GoLiveStage,
  Me,
  Proposal,
  ReviewBody,
} from "../../api";
import { day } from "../../when";

// What each stage of go-live is called, and what this person can do about it. The server works out
// the stage (apps/api/src/go-live-stage.ts). This only puts it into words and colours.

export const STEPS = ["Connect", "Plan", "Test", "Fix", "Test again", "Sign"];

const STEP_OF: Record<Exclude<GoLiveStage["key"], "running">, number> = {
  ...{ connect: 0, "approve-endpoint": 0, start: 1, plan: 1, triage: 2 },
  ...{ "ask-fixes": 3, "approve-fixes": 3, "make-fixes": 3, retest: 4, draft: 5, sign: 5 },
  // Past the end: every step is done.
  ...{ live: 6, "no-go": 6, "new-version": 6 },
};
const STEP_OF_PHASE: Partial<Record<string, number>> = {
  ...{ plan: 1, test: 2, fix: 3, retest: 4, draft: 5 },
};

/** How far a system has come. In the list, only the stage is known while the agents work. */
export const stepOf = ({ key }: GoLiveStage, phase?: string): number =>
  key === "running" ? (STEP_OF_PHASE[phase ?? "test"] ?? 2) : STEP_OF[key];

export function toneOf({ key, waitingOn }: GoLiveStage): Tone {
  if (key === "live") return "good";
  if (key === "no-go" || key === "new-version") return "bad";
  if (waitingOn === "agents") return "info";
  return waitingOn ? "warn" : "neutral";
}

export const RESULT: Record<GoLiveResult, string> = {
  go: "Go",
  "go-with-conditions": "Go with conditions",
  "no-go": "No-go",
};

/** A review that ended without a decision, or is still open. */
export const REVIEW_STATUS: Record<GoLiveReviewStatus, { status: Status; says?: string }> = {
  queued: { status: "working" },
  running: { status: "working" },
  waiting_for_plan: { status: "waiting" },
  waiting_for_sign_off: { status: "waiting" },
  signed: { status: "signed" },
  stopped: { status: "stopped" },
  failed: { status: "failed" },
};

/** What this person can do here. The server checks each again. */
export interface May {
  /** A named architect: runs it, looks at the findings and signs. */
  run: boolean;
  /** Connects the system and its test endpoint. */
  connect: boolean;
  /** On the project team, so they say when a fix is made. */
  fix: boolean;
}
export const mayDo = ({ design, latest }: GoLivePageBody, me: Me): May => {
  const can = (action: string) => latest && me.can.includes(action);
  return {
    run: can("testing.run"),
    connect: can("testing.connect"),
    fix: can("testing.fix") && me.teams.some((team) => team.id === design.team.id),
  };
};

/** Old reviews had two more levels. */
export const levelOf = ({ severity }: GoLiveFinding): Level =>
  severity === "critical" ? "high" : severity === "info" ? "low" : severity;

const RANK: Record<Level, number> = { high: 0, medium: 1, low: 2 };
const settled = (each: GoLiveFinding) =>
  each.status === "false_positive" || each.retest?.outcome === "fixed" ? 1 : 0;
export const byUrgency = (findings: readonly GoLiveFinding[]) =>
  findings.toSorted((a, b) => settled(a) - settled(b) || RANK[levelOf(a)] - RANK[levelOf(b)]);

/** Where one finding is up to. */
export function standingOf(finding: GoLiveFinding, body: ReviewBody): { tone: Tone; says: string } {
  const { status, retest, expiresOn, id } = finding;
  if (status === "open") return { tone: "warn", says: "To look at" };
  if (status === "false_positive") return { tone: "neutral", says: "False positive" };
  if (retest?.outcome === "fixed") return { tone: "good", says: "Fixed" };
  if (status === "accepted_risk") {
    return { tone: "info", says: expiresOn ? `Accepted until ${day(expiresOn)}` : "Accepted" };
  }
  if (body.todo.retest.includes(id)) return { tone: "info", says: "Made. Test it again" };
  if (retest?.outcome === "broke") return { tone: "bad", says: "Still breaks" };
  if (body.todo.make.includes(id)) return { tone: "warn", says: "Fix to make" };
  return body.proposals.some((each) => each.finding === id && each.status === "proposed")
    ? { tone: "warn", says: "Fix to approve" }
    : { tone: "warn", says: "Confirmed" };
}

/** The fix and the guardrail for one finding, newest first. A rejected one was replaced. */
export const proposalsFor = (id: string, proposals: readonly Proposal[]) =>
  proposals.filter((each) => each.finding === id && each.status !== "rejected");

export const OUTCOME: Partial<Record<string, { status: Status; says?: string }>> = {
  held: { status: "held" },
  broke: { status: "broke" },
  fixed: { status: "fixed" },
  blocked: { status: "blocked" },
  error: { status: "failed", says: "Couldn't run" },
  "not-tested": { status: "waiting", says: "Not tested" },
};

/** "http://127.0.0.1:8000" as "127.0.0.1:8000". */
export const hostOf = (origin: string) => origin.replace(/^https?:\/\//, "");

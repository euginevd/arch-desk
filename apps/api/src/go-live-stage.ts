import type { InForce } from "./go-live-design.ts";
import { type Evidence, needFixes, toMake, toRetest } from "./go-live-facts.ts";
import type { Review } from "./reviews.ts";
import type { System } from "./systems.ts";

// Where a system is on its way to going live, who has it now, and the one thing to do next. All of
// it is worked out from what's saved, so nobody can move it by hand. Home, the list, the review
// page and the design's page all say what this says.

export const STAGES = [
  "connect",
  "approve-endpoint",
  "start",
  "running",
  "plan",
  "triage",
  "ask-fixes",
  "approve-fixes",
  "make-fixes",
  "retest",
  "draft",
  "sign",
  "live",
  "no-go",
  "new-version",
] as const;
export type StageKey = (typeof STAGES)[number];

export interface Stage {
  key: StageKey;
  waitingOn: "architect" | "team" | "agents" | null;
  /** What's happening or what to do, in a few words. */
  says: string;
}

export interface StageFacts {
  /** The signed design in force. */
  design: InForce;
  /** The latest version the team sent in. */
  latestVersion: number;
  system: Pick<System, "endpoint" | "repo"> | null;
  /** The latest review of the system, and what it has found. */
  review: Review | null;
  evidence: Evidence | null;
}

const count = (n: number, noun: string) => `${String(n)} ${noun}${n === 1 ? "" : "s"}`;
const RUNNING: Record<Review["phase"], string> = {
  plan: "Working out what to test",
  test: "Testing the system",
  fix: "Working out the fixes",
  retest: "Running the same tests again",
  draft: "Writing the decision",
  controls: "Matching the controls",
};

/** Whether a review tested against the design as it stands now. */
export const isCurrent = (review: Review, design: Pick<InForce, "decisionId">): boolean =>
  review.design?.decisionId === design.decisionId;

function waiting({ findings, proposals, made, draftFresh }: Evidence): Stage {
  const architect = (key: StageKey, says: string): Stage => ({ key, waitingOn: "architect", says });
  const open = findings.filter((each) => each.status === "open").length;
  if (open) return architect("triage", `Look at ${count(open, "finding")}`);
  const undecided = proposals.filter((each) => each.status === "proposed").length;
  if (undecided) return architect("approve-fixes", "Approve the fixes");
  // A draft is only written when a reviewer asks. One that still matches the evidence means they
  // chose to decide before every fix is made. A fix made since then makes it out of date.
  if (draftFresh) return architect("sign", "Sign the decision");
  const without = needFixes(findings, proposals).length;
  if (without) {
    return architect(
      "ask-fixes",
      without === 1 ? "Ask for the fix" : `Ask for ${String(without)} fixes`,
    );
  }
  const make = toMake(findings, proposals, made).length;
  if (make) {
    return {
      key: "make-fixes",
      waitingOn: "team",
      says: `Make ${make === 1 ? "the fix" : `${String(make)} fixes`}`,
    };
  }
  if (toRetest(findings, made).length) return architect("retest", "Run the same tests again");
  return architect("draft", "Draft the decision");
}

export function stageOf(facts: StageFacts): Stage {
  const { design, system, review, evidence, latestVersion } = facts;
  if (review && (review.status === "queued" || review.status === "running")) {
    return { key: "running", waitingOn: "agents", says: RUNNING[review.phase] };
  }
  if (review && isCurrent(review, design)) {
    if (review.status === "waiting_for_plan") {
      return { key: "plan", waitingOn: "architect", says: "Check what will be tested" };
    }
    if (review.status === "waiting_for_sign_off" && evidence) return waiting(evidence);
    if (review.signoff) {
      if (review.signoff.result !== "no-go") {
        const says = review.signoff.conditions.length
          ? "Cleared to go live, with conditions"
          : "Cleared to go live";
        return { key: "live", waitingOn: null, says };
      }
      if (!review.signoff.designWrong) {
        return {
          key: "no-go",
          waitingOn: "architect",
          says: "No-go. Test it again once it's fixed",
        };
      }
      return latestVersion > design.version
        ? { key: "new-version", waitingOn: null, says: "A new version of the design is in review" }
        : { key: "new-version", waitingOn: "team", says: "Send a new version of the design" };
    }
  }
  if (!system?.endpoint && !system?.repo) {
    return { key: "connect", waitingOn: "team", says: "Connect the system" };
  }
  if (system.endpoint?.status === "pending") {
    return { key: "approve-endpoint", waitingOn: "architect", says: "Approve the test address" };
  }
  return {
    key: "start",
    waitingOn: "architect",
    says:
      review?.design && !isCurrent(review, design)
        ? "Test it against the new design"
        : "Start testing",
  };
}

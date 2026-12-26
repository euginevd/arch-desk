import type { Level } from "@arch-desk/schemas";
import type { PlanScope } from "./plan.ts";
import type { FindingStatus, Severity } from "./findings.ts";
import type { Decision } from "./trace.ts";

// Where a system stands, worked out from the evidence: which findings are still open, and the
// result that follows. No agent sets either (docs/analysts.md 2).

export const NOT_TESTED_CONDITION =
  "Connect a test endpoint and run the tests before go-live. Nothing was tested in this review.";

export interface StandingFinding {
  id: string;
  test: string;
  title: string;
  severity: Severity;
  status: FindingStatus;
  retest: { outcome: string } | null;
}

/** Not fixed on a retest, and nobody has accepted it or called it a false positive. */
export const isOpen = (f: Pick<StandingFinding, "status" | "retest">): boolean =>
  f.status !== "false_positive" && f.status !== "accepted_risk" && f.retest?.outcome !== "fixed";

/** A finding's level. Old reviews rated some findings critical, and that's high here. */
export const levelIn = (severity: Severity): Level =>
  severity === "critical" ? "high" : severity === "info" ? "low" : severity;

export interface Evidence {
  /** False when the system has no test endpoint. */
  tested: boolean;
  findings: readonly Pick<StandingFinding, "severity" | "status" | "retest">[];
  /** Tests that couldn't run, so they prove nothing. */
  blocked: readonly string[];
  untested: PlanScope["untested"];
  /** A supplier has something missing, or nobody could check them. */
  suppliersOpen?: boolean;
}

/** High and still open is a no-go. Anything else left over needs a condition. */
export function resultFrom(evidence: Evidence): Decision["result"] {
  const { tested, findings, blocked, untested, suppliersOpen = false } = evidence;
  const real = findings.filter((each) => each.status !== "false_positive");
  if (real.some((each) => isOpen(each) && levelIn(each.severity) === "high")) return "no-go";
  const left =
    !tested ||
    blocked.length > 0 ||
    untested.length > 0 ||
    suppliersOpen ||
    real.some((each) => isOpen(each) || each.status === "accepted_risk");
  return left ? "go-with-conditions" : "go";
}

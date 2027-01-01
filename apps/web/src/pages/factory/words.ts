import type { Tone } from "@arch-desk/ui";
import type { FactoryBuild, FactoryGate, FactoryIssue, FactoryStatus } from "../../api";

export const GATE_NAMES: Record<FactoryGate["gate"], string> = {
  code: "Code",
  secrets: "Secrets",
  dependencies: "Dependencies",
  infrastructure: "Infrastructure",
  instructions: "AI instructions",
  tests: "Tests",
  review: "Security review",
};
export const STATUS: Record<FactoryStatus, { says: string; tone: Tone }> = {
  working: { says: "Building", tone: "info" },
  look: { says: "With security", tone: "warn" },
  approval: { says: "Ready to approve", tone: "warn" },
  stuck: { says: "Needs its delivery lead", tone: "warn" },
  held: { says: "Held", tone: "bad" },
  released: { says: "Released", tone: "good" },
  stopped: { says: "Stopped", tone: "neutral" },
};

/** What's happening now, and who it's with. */
export function nowOf({ status, problem, issues, release, hold }: FactoryBuild): string {
  const at = issues.find((each) => each.status !== "merged");
  switch (status) {
    case "working":
      if (release.approved) return `${release.approved.by} approved it, and it's being released.`;
      if (!issues.length) return "The planner is splitting the design into issues.";
      return at
        ? `The agents are on issue ${String(at.n)}: ${at.title}.`
        : "Every gate is checking the whole app.";
    case "look":
      return `A security reviewer has to read issue ${String(at?.n ?? "")} before it's merged. ${at?.why ?? ""}`;
    case "approval":
      return "Every gate passed. A security reviewer reads the evidence and approves the release.";
    case "stuck":
      return problem ?? "The agents need a person to say what happens next.";
    case "held":
      return hold ? `${hold.by} stopped every build: ${hold.why}` : "Every build is stopped.";
    case "released":
      return `${release.approved?.by ?? "A security reviewer"} approved it. The sponsor accepts the test results next.`;
    case "stopped":
      return "It was stopped, and nothing from it was released.";
  }
}

export const ISSUE: Record<FactoryIssue["status"], { says: string; tone: Tone }> = {
  todo: { says: "To do", tone: "neutral" },
  look: { says: "With security", tone: "warn" },
  passed: { says: "Passed", tone: "good" },
  merged: { says: "Merged", tone: "good" },
};

export const gateSays = ({ passed, problem, findings }: FactoryGate) =>
  problem
    ? "Didn't finish"
    : passed
      ? findings.length
        ? `Passed, ${String(findings.length)} to note`
        : "Passed"
      : "Failed";

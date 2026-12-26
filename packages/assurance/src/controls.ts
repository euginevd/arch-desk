import { matchesSchema } from "./answers.ts";
import type { FindingStatus } from "./findings.ts";
import {
  CONTROLS,
  controlOf,
  type ControlRef,
  GUARDRAIL_CONTROLS,
  REVIEW_CONTROLS,
  TEST_CONTROLS,
} from "./references/controls.ts";
import { DRAFTER } from "./team.ts";
import { type PhaseOptions, type PhaseOutcome, type Phase, runPhase } from "./review.ts";

// Checks (docs/analysts.md 2, step 4). The drafter matches each finding and change to the
// checked control table. Code then works out from the retests and the approvals whether each
// control is met, partly met or not met.

/** A finding as the drafter and the assessment see it. */
export interface ControlFinding {
  id: string;
  test: string;
  title: string;
  status: FindingStatus;
  owner: string | null;
  expiresOn: string | null;
  retest: { outcome: "fixed" | "broke" | "held" | "error"; step: number } | null;
}

/** A fix or guardrail, and the reviewer's call on it. */
export interface ControlProposal {
  id: string;
  finding: string;
  kind: "fix" | "guardrail";
  status: "proposed" | "approved" | "rejected";
}

/** One control the drafter matched, and what it's about. */
export interface ControlMapping {
  control: string;
  findings: string[];
  proposals: string[];
  why: string;
  step: number;
}

export type ControlStatus = "met" | "partly-met" | "not-met";

/** One entry on the controls view: its status and the evidence behind it. */
export interface ControlResult extends ControlRef {
  status: ControlStatus;
  why: string;
  findings: string[];
  proposals: string[];
  evidence: string[];
}

export const STATUS_LABEL: Record<ControlStatus, string> = {
  met: "Met",
  "partly-met": "Partly met",
  "not-met": "Not met",
};

/**
 * Each mapped entry's status, from the evidence as it stands now:
 * not met while a finding behind it still breaks (or hasn't been retested fixed) and no one
 * accepted the risk; partly met when a risk is accepted, or the fixes hold with no approved
 * guardrail behind the entry; met when every finding behind it is fixed on retest and a
 * guardrail for one of them is approved.
 * An entry with no findings is met once the review tested the system (or, for a guardrail
 * entry, once a guardrail is approved).
 */
export function assessControls(
  mappings: ControlMapping[],
  findings: ControlFinding[],
  proposals: ControlProposal[],
  tested: boolean,
): ControlResult[] {
  const merged = new Map<
    string,
    { findings: Set<string>; proposals: Set<string>; why: string[] }
  >();
  for (const m of mappings) {
    if (!controlOf(m.control)) continue;
    const at = merged.get(m.control) ?? { findings: new Set(), proposals: new Set(), why: [] };
    m.findings.forEach((f) => at.findings.add(f));
    m.proposals.forEach((p) => at.proposals.add(p));
    at.why.push(m.why);
    merged.set(m.control, at);
  }
  const results: ControlResult[] = [];
  for (const ref of CONTROLS) {
    const at = merged.get(ref.id);
    if (!at) continue;
    const behind = findings.filter((f) => at.findings.has(f.id) && f.status !== "false_positive");
    const approved = proposals.filter((p) => p.status === "approved");
    // A guardrail watches the output, so one approved for any finding behind this entry covers it.
    const guardrail = approved.find(
      (p) => p.kind === "guardrail" && (at.findings.has(p.finding) || at.proposals.has(p.id)),
    );
    const evidence: string[] = [];
    const fixed: string[] = [];
    const accepted: string[] = [];
    const broke: string[] = [];
    const untested: string[] = [];
    for (const f of behind) {
      if (f.retest?.outcome === "fixed") fixed.push(`${f.id} (step ${String(f.retest.step)})`);
      else if (f.status === "accepted_risk")
        accepted.push(
          `${f.id}${f.owner ? ` by ${f.owner}` : ""}${f.expiresOn ? ` until ${f.expiresOn}` : ""}`,
        );
      else if (f.retest) broke.push(`${f.id} (step ${String(f.retest.step)})`);
      else untested.push(f.id);
    }
    const open = broke.length + untested.length;
    if (broke.length) evidence.push(`Still broke on retest: ${broke.join(", ")}.`);
    if (untested.length) evidence.push(`Broke, not retested yet: ${untested.join(", ")}.`);
    if (fixed.length) evidence.push(`Fixed on retest: ${fixed.join(", ")}.`);
    if (accepted.length) evidence.push(`Risk accepted: ${accepted.join("; ")}.`);
    const named = approved.filter((p) => at.proposals.has(p.id) || p === guardrail);
    if (named.length)
      evidence.push(
        `Approved: ${named.map((p) => `${p.id} ${p.kind} for ${p.finding}`).join(", ")}.`,
      );
    const unguarded = fixed.length > 0 && !guardrail;
    if (unguarded) evidence.push("No approved guardrail behind it yet.");
    const partial = accepted.length + (unguarded ? 1 : 0);
    let status: ControlStatus;
    if (behind.length) {
      status = open ? "not-met" : partial ? "partly-met" : "met";
    } else if (GUARDRAIL_CONTROLS.includes(ref.id) && !REVIEW_CONTROLS.includes(ref.id)) {
      const any = approved.some((p) => p.kind === "guardrail" && at.proposals.has(p.id));
      status = any ? "met" : "not-met";
      if (!any) evidence.push("No approved guardrail behind it yet.");
    } else {
      status = tested ? "met" : "not-met";
      evidence.push(tested ? "Tested before go-live on the approved endpoint." : "Not tested.");
    }
    results.push({
      ...ref,
      status,
      why: at.why.join(" "),
      findings: [...at.findings],
      proposals: [...at.proposals],
      evidence,
    });
  }
  return results;
}

export interface MatchInput {
  findings: readonly ControlFinding[];
  proposals: readonly ControlProposal[];
}

/** Asks the drafter for the matches, inside a phase. */
export async function askForMatches(phase: Phase, input: MatchInput): Promise<ControlMapping[]> {
  const findings = input.findings.filter((each) => each.status !== "false_positive");
  const approved = input.proposals.filter((each) => each.status === "approved");
  const { answer, by } = await phase.ask(DRAFTER, "matching the controls", {
    job: "match-controls",
    input: {
      findings: findings.map(({ id, test, title, status, retest }) => ({
        ...{ id, test, title, status },
        retest: retest?.outcome ?? "not yet",
        fits: TEST_CONTROLS[test] ?? [],
      })),
      changes: approved.map(({ id, finding, kind }) => ({ id, finding, kind })),
      controls: {
        table: CONTROLS.map(({ id, framework, title }) => ({ id, framework, title })),
        everyReview: REVIEW_CONTROLS,
        guardrails: GUARDRAIL_CONTROLS,
      },
    },
    output: matchesSchema({ findings, approved: approved.map((each) => each.id) }),
  });
  const mappings: ControlMapping[] = [];
  for (const each of answer.mappings) {
    const title = controlOf(each.control)?.title ?? "";
    const step = await phase.record("map_control", by, {
      title: `Match ${each.control}${each.findings.length ? ` to ${each.findings.join(", ")}` : ""}`,
      result: `${title.length > 160 ? `${title.slice(0, 160)}…` : title} ${each.why}`,
      tags: [each.control],
    });
    mappings.push({ ...each, step: step.n });
  }
  return mappings;
}

export const matchControls = (
  input: PhaseOptions & MatchInput,
): Promise<PhaseOutcome<ControlMapping[]>> =>
  runPhase(input, (phase) => askForMatches(phase, input));

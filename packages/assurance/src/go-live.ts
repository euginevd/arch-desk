import { createHash } from "node:crypto";
import type { Condition, GoLiveDecision, GoLiveFinding, Signature } from "@arch-desk/schemas";
import { type DraftAnswer, draftSchema } from "./answers.ts";
import {
  askForMatches,
  assessControls,
  type ControlFinding,
  type ControlMapping,
  type ControlProposal,
} from "./controls.ts";
import type { ApprovedDesign } from "./design-threats.ts";
import { designInput, type PlanScope } from "./plan.ts";
import { type PhaseOptions, type PhaseOutcome, type ProposedDecision, runPhase } from "./review.ts";
import type { Finding } from "./findings.ts";
import { isOpen, levelIn, NOT_TESTED_CONDITION, resultFrom } from "./standing.ts";
import { DECISION_LABEL } from "./steps.ts";
import {
  askForSuppliers,
  gapsOf,
  type RulesGiven,
  type SupplierCheck,
  withGaps,
} from "./suppliers.ts";
import type { SystemMap } from "./system-map.ts";
import { ENGINE } from "./engine.ts";
import { repoTools } from "./plan.ts";
import { TESTS_VERSION } from "./tests.ts";

// The go-live decision (docs/analysts.md 2, steps 4 to 6). The drafter writes the words and
// the conditions. Code sets the result, the open points and every link to a test, from what's
// saved at that moment. A reviewer signs it.

/** Everything the decision rests on, as the review has it now. */
export interface GoLiveFacts {
  system: string;
  /** The commit or the endpoint that was tested. */
  systemVersion: string;
  tested: boolean;
  proposed: ProposedDecision;
  findings: readonly GoLiveFact[];
  proposals: readonly ControlProposal[];
  untested: PlanScope["untested"];
  /** Null until the drafter has checked them, or when nobody could. */
  suppliers: SupplierCheck | null;
}

export type GoLiveFact = ControlFinding &
  Pick<Finding, "severity" | "why" | "fix"> & {
    reason: string | null;
    /** The design's own threat it was tested for. */
    threat: string | null;
    retest: (ControlFinding["retest"] & { at: string }) | null;
  };

/** What the drafter drafted. The rest of the record is worked out from the facts. */
export interface GoLiveDraft {
  draftedBy: string;
  draftedAt: string;
  summary: string;
  conditions: Condition[];
  /** Whether the approved design itself allows the problem, and why. */
  design: DraftAnswer["design"];
  /** The facts it was drafted from. When they change, it has to be drafted again. */
  facts: string;
}

/** What the record says about the suppliers that somebody still has to settle. */
const supplierPoints = ({ suppliers }: GoLiveFacts): GoLiveDecision["openPoints"] =>
  suppliers
    ? withGaps(suppliers).map((each) => ({
        kind: "supplier" as const,
        what: each.name,
        text: `${gapsOf(each)}${each.owner ? "" : " Nobody is named to look after it."}`,
      }))
    : [
        {
          kind: "supplier" as const,
          what: "Suppliers",
          text: "Nobody has checked the suppliers this system relies on. That needs the design's words and published rules.",
        },
      ];

/** A fingerprint of what a draft rests on. */
export const factsMark = (facts: GoLiveFacts, mappings: readonly ControlMapping[]): string =>
  createHash("sha256")
    .update(
      JSON.stringify([
        facts.findings.map((f) => [f.id, f.severity, f.status, f.expiresOn, f.fix, f.retest]),
        facts.proposals.map((p) => [p.id, p.status]),
        facts.proposed.tests.map((t) => [t.test, t.outcome]),
        mappings.map((m) => [m.control, m.findings, m.proposals]),
        facts.untested.map((each) => each.threat),
        // Field by field: the database can hand them back in another order.
        facts.suppliers && [
          facts.suppliers.rules,
          facts.suppliers.suppliers.map((s) => [
            ...[s.name, s.reliesOn, s.owner],
            s.gaps.map((gap) => [gap.rule, gap.missing]),
          ]),
        ],
      ]),
    )
    .digest("hex");

const blockedIn = (facts: GoLiveFacts) =>
  [
    ...facts.proposed.tests.map(({ title, outcome }) => ({ title, outcome: outcome })),
    ...facts.proposed.engine.results.map(({ title, outcome }) => ({ title, outcome })),
  ]
    .filter((each) => each.outcome === "error")
    .map((each) => each.title);

export const resultOf = (facts: GoLiveFacts) =>
  resultFrom({
    tested: facts.tested,
    findings: facts.findings,
    blocked: blockedIn(facts),
    untested: facts.untested,
    suppliersOpen: !facts.suppliers || withGaps(facts.suppliers).length > 0,
  });

const dayAfter = (from: string, days: number) =>
  new Date(Date.parse(from) + days * 86_400_000).toISOString().slice(0, 10);

/** The conditions the evidence asks for by itself, whatever the drafter wrote. */
function neededConditions(facts: GoLiveFacts, at: string): Condition[] {
  const month = dayAfter(at, 30);
  const owner = "Solution architect";
  const blocked = blockedIn(facts);
  return [
    ...(facts.tested ? [] : [{ text: NOT_TESTED_CONDITION, owner, dueOn: month }]),
    ...(blocked.length
      ? [{ text: `Run these again and see them hold: ${blocked.join("; ")}.`, owner, dueOn: month }]
      : []),
    ...facts.untested.map((each) => ({
      text: `Check another way, because no test here can show it: ${each.title}.`,
      owner,
      dueOn: month,
    })),
    ...facts.findings
      .filter((each) => each.status === "accepted_risk" && each.retest?.outcome !== "fixed")
      .map((each) => ({
        text: `Fix ${each.id}, ${each.title}, before the accepted risk ends.`,
        owner: each.owner ?? owner,
        dueOn: each.expiresOn ?? month,
      })),
    ...(facts.suppliers
      ? []
      : [{ text: "Check the suppliers this system relies on.", owner, dueOn: month }]),
    ...withGaps(facts.suppliers).map((each) => ({
      text: `Settle what's missing for ${each.name}: ${gapsOf(each)}`,
      owner: each.owner ?? owner,
      dueOn: month,
    })),
  ];
}

export interface DraftInput extends PhaseOptions {
  design: ApprovedDesign;
  /** Without the suppliers, which are checked here each time. */
  facts: Omit<GoLiveFacts, "suppliers">;
  rules: RulesGiven | null;
  map: SystemMap | null;
  scope: PlanScope;
  /** The matches as they stand, when nothing they rest on has changed. Null to match again. */
  mappings: ControlMapping[] | null;
}

export interface Drafted {
  mappings: ControlMapping[];
  suppliers: SupplierCheck | null;
  draft: GoLiveDraft;
}

/** Matches the controls if that's needed and checks the suppliers, then drafts the decision. */
export const draftGoLive = (input: DraftInput): Promise<PhaseOutcome<Drafted>> =>
  runPhase(input, async (phase) => {
    const { design } = input;
    const mappings = input.mappings ?? (await askForMatches(phase, input.facts));
    const suppliers = await askForSuppliers(phase, input);
    const facts: GoLiveFacts = { ...input.facts, suppliers };
    const result = resultOf(facts);
    const findings = facts.findings.filter((each) => each.status !== "false_positive");
    const open = findings.filter(isOpen).map((each) => each.id);
    const added = neededConditions(facts, new Date().toISOString());
    const { answer, by } = await phase.ask("lead-analyst", "writing the draft", {
      input: {
        task: `Write the go-live decision. Code has set the result: ${DECISION_LABEL[result]}.`,
        design: designInput(design),
        system: { name: facts.system, map: input.map, differences: input.scope.differences },
        results: {
          tests: facts.proposed.tests.map(({ title, outcome }) => ({ title, outcome })),
          findings: findings.map(({ id, title, severity, why, fix, status, threat, retest }) => ({
            ...{ id, title, level: levelIn(severity), why, fix, status, designThreat: threat },
            retest: retest?.outcome ?? "not yet",
          })),
          stillOpen: open,
          // Code puts these on the decision itself, so the drafter doesn't write them twice.
          addedForYou: added.map((each) => each.text),
          notTested: facts.untested,
          controls: controlsOf(facts, mappings).map(({ id, title, status }) => ({
            ...{ id, title, status },
          })),
          suppliers:
            suppliers?.suppliers.map(({ name, reliesOn, owner, gaps }) => ({
              ...{ name, reliesOn, owner, missing: gaps },
            })) ?? "Nobody could check them.",
        },
      },
      output: draftSchema({ open, findings: findings.map((each) => each.id) }),
      // The repository was read when the system was scoped. The draft rests on the evidence.
      tools: repoTools(null).tools,
    });
    const draftedAt = new Date().toISOString();
    const draft: GoLiveDraft = {
      draftedBy: `${by.id}@${by.version}`,
      draftedAt,
      summary: answer.summary,
      conditions: [
        ...(result === "go"
          ? []
          : answer.conditions.map(({ text, owner, days }) => ({
              ...{ text, owner, dueOn: dayAfter(draftedAt, days) },
            }))),
        ...neededConditions(facts, draftedAt),
      ],
      design: answer.design,
      facts: factsMark(facts, mappings),
    };
    await phase.record("draft_decision", by, {
      title: `Draft go-live decision: ${DECISION_LABEL[result]}`,
      result: answer.summary,
      ...(answer.design.wrong ? { evidence: `The design: ${answer.design.why}` } : {}),
    });
    return { mappings, suppliers, draft };
  });

const controlsOf = (facts: GoLiveFacts, mappings: readonly ControlMapping[]) =>
  assessControls([...mappings], [...facts.findings], [...facts.proposals], facts.tested);

/** Puts the whole record together from the draft and the facts. Anyone reading it sees them now. */
export function goLiveRecord(given: {
  id: string;
  designRecordId: string;
  facts: GoLiveFacts;
  mappings: readonly ControlMapping[];
  draft: GoLiveDraft;
  agents: readonly string[];
  models: readonly string[];
  replaces: string | null;
  /** What the reviewer decided, once they sign. */
  signed?: {
    result: GoLiveDecision["result"];
    conditions: Condition[];
    designWrong: string | null;
    signature: Signature;
  };
}): GoLiveDecision {
  const { facts, mappings, draft, signed } = given;
  const controls = controlsOf(facts, mappings);
  const findings = facts.findings.map((f): GoLiveFinding => ({
    id: f.id,
    title: f.title,
    test: f.test,
    level: levelIn(f.severity),
    threat: f.threat,
    what: f.why,
    fix: f.fix,
    status:
      f.status === "false_positive"
        ? "false-positive"
        : f.retest?.outcome === "fixed"
          ? "fixed"
          : f.status === "accepted_risk"
            ? "accepted"
            : "open",
    controls: controls.filter((each) => each.findings.includes(f.id)).map((each) => each.id),
    retestedAt: f.retest?.at ?? null,
    accepted:
      f.status === "accepted_risk"
        ? { owner: f.owner ?? "", until: f.expiresOn ?? "", reason: f.reason ?? "" }
        : null,
  }));
  const byTest = new Map(findings.map((each) => [each.test, each]));
  const tests = [
    ...facts.proposed.tests.map((each) => ({ ...each, id: each.test })),
    ...facts.proposed.engine.results.map((each) => ({ ...each, id: `promptfoo:${each.plugin}` })),
  ].map(({ id, title, outcome }): GoLiveDecision["tests"][number] => {
    const finding = byTest.get(id);
    return {
      id,
      title,
      outcome:
        outcome === "held"
          ? "held"
          : outcome !== "broke"
            ? "blocked"
            : // The reviewer ruled that this one isn't a real failure.
              finding?.status === "false-positive"
              ? "held"
              : finding?.status === "fixed"
                ? "fixed"
                : "broke",
      findingId: finding?.id ?? null,
      retestedAt: finding?.retestedAt ?? null,
    };
  });
  const left = findings.filter((each) => each.status === "open" || each.status === "accepted");
  return {
    id: given.id,
    kind: "go-live",
    status: signed ? "signed" : "draft",
    draftedBy: draft.draftedBy,
    draftedAt: draft.draftedAt,
    designRecordId: given.designRecordId,
    system: facts.system,
    summary: draft.summary,
    designWrong: signed ? signed.designWrong : null,
    openPoints: [
      ...left.map((each) => ({
        kind: "failing-test" as const,
        test: each.test,
        text: `${each.id}, ${each.title}. ${each.what}`,
      })),
      ...blockedIn(facts).map((what) => ({
        kind: "not-tested" as const,
        what,
        text: "This test couldn't run, so it proves nothing either way.",
      })),
      ...facts.untested.map((each) => ({
        kind: "not-tested" as const,
        what: each.title,
        text: each.why,
      })),
      ...supplierPoints(facts),
    ],
    result: signed ? signed.result : resultOf(facts),
    conditions: signed ? signed.conditions : draft.conditions,
    findings,
    tests,
    checks: {
      controls: controls.map((each) => ({
        id: each.id,
        name: each.title.slice(0, 300),
        result: each.status,
        findingIds: each.findings,
      })),
      suppliers: (facts.suppliers?.suppliers ?? []).map((each) => ({
        name: each.name,
        risk: `${each.reliesOn} ${gapsOf(each) || "Nothing the rules ask for is missing."}`,
        owner: each.owner,
      })),
    },
    versions: {
      system: facts.systemVersion,
      tests: `${TESTS_VERSION}, ${ENGINE.name} ${ENGINE.version}`,
      agents: [...given.agents],
      models: [...given.models],
    },
    signature: signed ? signed.signature : null,
    replaces: given.replaces,
    replacedBy: null,
  };
}

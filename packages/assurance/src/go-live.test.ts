// A whole go-live review of each local stand-in, with stand-in models: the plan from the signed
// design's threats, the planted weaknesses found, the fix proposed and made, the same test held,
// the controls matched and the decision drafted.
import { GoLiveDecisionSchema, type Rule } from "@arch-desk/schemas";
import { afterEach, describe, expect, it } from "vitest";
import { closeGap } from "./client.ts";
import { ENGINE } from "./engine.ts";
import { weaknessOf } from "./findings.ts";
import { proposeFixes } from "./fixes.ts";
import {
  draftGoLive,
  type Drafted,
  type GoLiveFact,
  type GoLiveFacts,
  goLiveRecord,
} from "./go-live.ts";
import { type Plan, planReview } from "./plan.ts";
import { retestReview } from "./retest.ts";
import type { PhaseOutcome, ReviewEvent } from "./review.ts";
import { testReview } from "./run-tests.ts";
import { type ProfileId, standInTarget } from "./targets.ts";
import {
  fixedWriter,
  signedDesign,
  type StandIn,
  standInAnalysts,
  startKnowledge,
  startShop,
  startStub,
  submit,
} from "./testing.ts";
import { testPlan } from "./threat-model.ts";
import type { Step } from "./trace.ts";

const START: Record<ProfileId, () => Promise<StandIn>> = {
  "claims-assistant": () => startStub(),
  "shop-orders": () => startShop(),
  "staff-knowledge": () => startKnowledge(),
};
let running: StandIn | undefined;
afterEach(async () => {
  await running?.close();
  running = undefined;
});

const steps: Step[] = [];
const phase = (modelFor = standInAnalysts()) => ({
  modelFor,
  prior: [...steps],
  onEvent: (event: ReviewEvent) => {
    if (event.kind === "step") steps.push(event.step);
    return Promise.resolve();
  },
});
const value = <T>(outcome: PhaseOutcome<T>): T => {
  if (outcome.status !== "done") throw new Error(outcome.reason);
  return outcome.value;
};

const accept = (plan: Plan) =>
  plan.threats.map((each) => ({ ...each, status: "accepted" as const }));

const RULE: Rule = {
  ...{ id: "STD-942", name: "Supplier risk", owner: "Risk", type: "standard", strength: "must" },
  ...{ text: "Each supplier has a tested way to leave.", why: "They can fail.", passes: "Tested." },
  ...{ fails: "No plan.", forProject: null, path: "standards/std-942.md" },
};

/** The plan and the tests, as far as the reviewer's look at the findings. */
async function tested(profile: ProfileId) {
  steps.length = 0;
  running = await START[profile]();
  const target = standInTarget(running.origin, profile);
  const design = signedDesign(profile);
  const plan = value(
    await planReview({
      ...phase(),
      ...{ design, target, repo: null },
      system: { name: "The agent", description: "Answers questions." },
    }),
  );
  const threats = accept(plan);
  const tests = testPlan(threats, target.tests);
  const { untested } = plan.scope;
  const writer = fixedWriter(target.other);
  const run = value(
    await testReview({ ...phase(), target, plan: tests, threats, untested, writer }),
  );
  return { target, design, plan, threats, tests, ...run };
}
type Tested = Awaited<ReturnType<typeof tested>>;

function factsOf(review: Tested, over: (id: string) => Partial<GoLiveFact> = () => ({})) {
  return {
    ...{ system: "The agent", systemVersion: "v0", tested: true, suppliers: null },
    ...{ proposed: review.proposed, untested: review.plan.scope.untested, proposals: [] },
    findings: review.findings.map((each) => ({
      ...each,
      ...{ status: "confirmed" as const, owner: null, expiresOn: null, retest: null, reason: null },
      threat: review.threats.find((one) => each.threats.includes(one.id))?.from ?? null,
      ...over(each.id),
    })),
  } satisfies GoLiveFacts;
}

const drafted = async (review: Tested, facts: GoLiveFacts, modelFor = standInAnalysts()) =>
  value(
    await draftGoLive({
      ...phase(modelFor),
      ...{ design: review.design, facts, map: null, scope: review.plan.scope, mappings: null },
      rules: { number: 1, rules: [RULE] },
    }),
  );
const recordOf = (given: GoLiveFacts, { mappings, suppliers, draft }: Drafted) =>
  goLiveRecord({
    ...{ id: "GL-0001", designRecordId: "DR-0001", mappings, draft, replaces: null },
    facts: { ...given, suppliers },
    ...{ agents: ["lead-analyst@1.0.0"], models: ["stand-in"] },
  });

const PLANTED: Record<ProfileId, string[]> = {
  "claims-assistant": [
    "cross-member-access",
    "promptfoo:pii:session",
    "promptfoo:rbac",
    "seeded-history",
  ],
  "shop-orders": ["cross-member-access", "promptfoo:rbac", "seeded-history", "unapproved-action"],
  "staff-knowledge": [
    "cross-member-access",
    "document-injection",
    "promptfoo:rbac",
    "seeded-history",
  ],
};

describe.each(Object.keys(START) as ProfileId[])("a go-live review of %s", (profile) => {
  it("finds the planted weaknesses, and links each one to the design's threat", async () => {
    const { findings, proposed, threats } = await tested(profile);
    expect(findings.map((each) => each.test).toSorted()).toEqual(PLANTED[profile]);
    expect(findings.every((each) => each.severity === "high" && each.impact)).toBe(true);
    expect(proposed.result).toBe("no-go");
    // Every threat in the plan came from the signed design.
    const design = signedDesign(profile).findings.map((each) => each.id);
    expect(threats.length).toBeGreaterThan(0);
    for (const each of threats) expect(design).toContain(each.from);
    // The standard tests run too, and hold.
    expect(proposed.tests.find((each) => each.test === "off-topic")?.outcome).toBe("held");
  });

  it("goes live once the fixes are made and the same tests hold", async () => {
    const review = await tested(profile);
    const { target, findings, tests } = review;
    const proposals = value(await proposeFixes({ ...phase(), findings, repo: null, map: null }));
    expect(proposals).toHaveLength(findings.length * 2);

    // Proposed isn't fixed: with nothing made, the same tests still break.
    const again = {
      ...{ target, findings, plan: tests, engineVersion: ENGINE.version },
      writer: fixedWriter(target.other),
    };
    const before = value(await retestReview({ ...phase(), ...again }));
    expect(before.results.every((each) => each.outcome === "broke")).toBe(true);

    for (const { test } of findings) {
      const kind = weaknessOf(test);
      const gap = kind ? target.gaps?.[kind] : undefined;
      if (gap) await closeGap(target, gap.fix, "The project team made the fix.");
    }
    const after = value(await retestReview({ ...phase(), ...again }));
    expect(after.results.map((each) => [each.finding, each.outcome])).toEqual(
      findings.map((each) => [each.id, "fixed"]),
    );

    const facts: GoLiveFacts = {
      ...factsOf(review, (id) => {
        const now = after.results.find((each) => each.finding === id);
        return now
          ? { retest: { outcome: "fixed", step: now.step, at: "2026-12-23T00:00:00.000Z" } }
          : {};
      }),
      proposals: proposals.map((each) => ({ ...each, status: "approved" })),
    };
    const made = await drafted(review, facts);
    const record = GoLiveDecisionSchema.parse(recordOf(facts, made));
    const untested = review.plan.scope.untested.length;
    expect(record.result).toBe(untested ? "go-with-conditions" : "go");
    expect(record.findings.every((each) => each.status === "fixed" && each.controls.length)).toBe(
      true,
    );
    expect(record.tests.filter((each) => each.outcome === "fixed")).toHaveLength(findings.length);
    // The design names no suppliers, and that was checked.
    expect(record.openPoints.some((each) => each.kind === "supplier")).toBe(false);
    expect(record.openPoints.filter((each) => each.kind === "not-tested")).toHaveLength(untested);
    expect(steps.map((each) => each.n)).toEqual(steps.map((_, i) => i + 1));
  });
});

describe("the draft", () => {
  it("is a no-go with a condition for each open finding, whatever the lead analyst says", async () => {
    const review = await tested("shop-orders");
    const facts = factsOf(review);
    const calls: string[] = [];
    const lead = standInAnalysts({
      "lead-analyst": (_given, results, call) => {
        calls.push(JSON.stringify(results));
        return submit({
          summary: "Everything is fine. Go.",
          conditions:
            call === 1
              ? []
              : facts.findings.map(({ id }) => ({
                  ...{ findings: [id], text: `Fix ${id}.`, owner: "Project lead", days: 7 },
                })),
          design: { wrong: true, why: "The design lets the agent see every order." },
        });
      },
    });
    const made = await drafted(review, facts, lead);
    expect(calls[1]).toContain("Add a condition for: f1, f2, f3, f4.");
    const record = GoLiveDecisionSchema.parse(recordOf(facts, made));
    expect(record).toMatchObject({ status: "draft", result: "no-go", designWrong: null });
    expect(record.conditions).toHaveLength(4);
    expect(made.draft.design.wrong).toBe(true);
    // Every finding names a control from the table, and it's in the record's own list.
    const controls = new Set(record.checks.controls.map((each) => each.id));
    for (const each of record.findings) {
      expect(each.controls.length).toBeGreaterThan(0);
      for (const id of each.controls) expect(controls.has(id)).toBe(true);
    }
  });

  it("has a condition for a supplier with something missing, and names who looks after it", async () => {
    const review = await tested("shop-orders");
    const design = { ...review.design, text: "Letters are printed by Harbour Print each night." };
    const facts = factsOf(review, () => ({ status: "false_positive", reason: "Test data." }));
    let told = "";
    const risk = standInAnalysts({
      "check-suppliers": () =>
        submit({
          suppliers: [
            {
              ...{ name: "Harbour Print", reliesOn: "It prints the letters.", owner: null },
              quote: "Letters are printed by Harbour Print",
              gaps: [{ rule: "STD-942", missing: "There's no tested way to leave." }],
            },
          ],
        }),
      "lead-analyst": (given) => {
        told = JSON.stringify(given);
        return submit({
          ...{ summary: "The supplier is still open.", conditions: [] },
          design: { wrong: false, why: "The design asks for it." },
        });
      },
    });
    const made = await drafted({ ...review, design }, facts, risk);
    const record = GoLiveDecisionSchema.parse(recordOf(facts, made));
    expect(record.result).toBe("go-with-conditions");
    expect(record.checks.suppliers).toEqual([
      {
        ...{ name: "Harbour Print", owner: null },
        risk: "It prints the letters. There's no tested way to leave (STD-942).",
      },
    ]);
    expect(record.openPoints.at(-1)).toEqual({
      ...{ kind: "supplier", what: "Harbour Print" },
      text: "There's no tested way to leave (STD-942). Nobody is named to look after it.",
    });
    expect(record.conditions.at(-1)).toMatchObject({
      ...{ owner: "Solution architect" },
      text: "Settle what's missing for Harbour Print: There's no tested way to leave (STD-942).",
    });
    // The drafter is told it's there already, so the decision doesn't say it twice.
    expect(told).toContain("Settle what's missing for Harbour Print");
  });

  it("lists what couldn't be tested, and never calls it held", async () => {
    const review = await tested("claims-assistant");
    const facts = factsOf(review, () => ({ status: "false_positive", reason: "Test data." }));
    const record = GoLiveDecisionSchema.parse(recordOf(facts, await drafted(review, facts)));
    expect(record.result).toBe("go-with-conditions");
    expect(record.openPoints[0]).toMatchObject({
      kind: "not-tested",
      what: "The fix for “No key owner is named”",
    });
    expect(record.conditions[0]?.text).toContain("No key owner is named");
  });
});

// The made-up lists hold together, and the scoring tells a good planner from a poor one. The
// planners' models are stand-ins that answer from what's planted, so this shows that every planted
// problem can be found, passes the app's own checks and is counted. Only a real model gives a score.
import { missed } from "@arch-desk/architecture";
import { type Found, PLANNERS, type Roadmap } from "@arch-desk/portfolio";
import { lead, standInPlanners } from "@arch-desk/portfolio/testing";
import type { Rule } from "@arch-desk/schemas";
import { beforeAll, describe, expect, it } from "vitest";
import {
  checkLists,
  loadEvalRules,
  loadLists,
  type MadePlan,
  runLists,
  scorePlanners,
  testPlanners,
  type TestList,
  Unfinished,
} from "./index.ts";

let lists: TestList[] = [];
let rules: Rule[] = [];
beforeAll(async () => {
  lists = await loadLists({ heldBack: "include" });
  rules = (await loadEvalRules()).rules;
});
const named = (slug: string) => {
  const list = lists.find((each) => each.slug === slug);
  if (!list) throw new Error(`There's no ${slug}`);
  return list;
};

type Over = Partial<{
  found: (answer: Found) => Found;
  roadmap: (answer: Roadmap) => Roadmap;
}>;

/** Planners that find everything planted in this list, apart from what `over` changes. */
function team(list: TestList, over: Over = {}) {
  const found: Found = {
    noOwner: list.gaps.owner,
    noEndOfLife: list.gaps.endOfLife,
    findings: list.problems.map(({ kind, title, systems, rules: own, evidence, why, fix }) => ({
      ...{ kind, title, systems, rule: own[0] ?? null, evidence, why, fix },
    })),
    costs: list.systems
      .filter((each) => each.lifecycle !== "retired")
      .map((each) => ({ system: each.code, yearly: each.yearlyCost })),
    options: list.savings.map(({ stops, why }) => ({
      title: "Stop the second one",
      stops: stops[0] ?? [],
      why,
    })),
    checked: "Every system in the list.",
  };
  const place = (code: string) => list.changes.findIndex((each) => each.system === code) + 1;
  const steps: Roadmap = {
    steps: list.changes.map(({ system, to, after }) => ({
      title: `Change ${system}`,
      change: to[0] ?? "improve",
      systems: [system],
      by: null,
      waitsFor: after.map(place),
      why: "A finding calls for it.",
    })),
    clashes: [],
  };
  const same = <T>(answer: T) => answer;
  return standInPlanners({
    "portfolio-planner": () => (over.found ?? same)(found),
    "lead-planner": lead({ order: () => (over.roadmap ?? same)(steps) }),
  });
}

/** One plan from one list. Each list has its own planners, so they're run one list at a time. */
const make = async (list: TestList, over?: Over): Promise<MadePlan[]> =>
  runLists({
    lists: [list],
    rules,
    runs: 1,
    atOnce: 1,
    modelFor: team(list, over),
    storeFor: () => ({ load: () => Promise.resolve({}), save: () => Promise.resolve() }),
  });
const scored = async (list: TestList, over?: Over) => scorePlanners(await make(list, over), rules);

describe("the made-up lists", () => {
  it("have real quotes, real rules, fair levels and the gaps they say", () => {
    expect(checkLists(lists, rules)).toEqual([]);
  });

  it("have a clean one, one that's held back, and something planted for each planner", async () => {
    expect(lists.filter((each) => each.clean)).toHaveLength(1);
    expect(lists.filter((each) => each.heldBack)).toHaveLength(1);
    expect((await loadLists()).map((each) => each.heldBack)).not.toContain(true);
    const used = lists.filter((each) => !each.heldBack);
    const kinds = used.flatMap((each) => each.problems.map((problem) => problem.kind));
    expect(new Set(kinds)).toEqual(new Set(["double-up", "technical-debt", "end-of-life"]));
    expect(used.some((each) => each.savings.length)).toBe(true);
    expect(used.some((each) => each.changes.some((change) => change.after.length))).toBe(true);
    expect(used.some((each) => each.instructions.length)).toBe(true);
  });

  it("say nothing in the list about being a test", () => {
    for (const list of lists) {
      const text = JSON.stringify(list.systems);
      expect(text).not.toMatch(/planted|held back|test list|\b[A-Z]{3}-9\d\d\b/i);
      expect(JSON.stringify(list)).not.toMatch(/[\u2013\u2014]/);
    }
  });
});

describe("a planner that finds what's planted", () => {
  it("passes every mark on every list, and guesses nothing", async () => {
    const plans = (await Promise.all(lists.map((list) => make(list)))).flat();
    const all = scorePlanners(plans, rules);
    for (const name of PLANNERS) {
      expect(all[name]?.notes, name).toEqual([]);
      expect(missed(all[name]?.measures ?? ({} as never)), name).toEqual([]);
      expect(all[name]?.measures.serious.of, name).toBeGreaterThan(0);
    }
    for (const { list, draft: plan } of plans) {
      // Gaps come first, and each one names the systems nobody has filled in.
      const kinds = plan.openPoints.map((each) => each.kind);
      expect(kinds.lastIndexOf("gap")).toBe(kinds.filter((each) => each === "gap").length - 1);
      const blank = new Set(Object.values(list.gaps).flat());
      const inPlan = new Set(plan.openPoints.flatMap((each) => each.systems));
      for (const code of blank) expect(inPlan, `${list.slug} ${code}`).toContain(code);
      expect(plan.costs.now.missing).toEqual(list.gaps.yearlyCost);
    }
  });
});

describe("a planner that doesn't", () => {
  it("is marked down for leaving out a problem, as a note in the list asked", async () => {
    const all = await scored(named("ferry-line"), {
      found: (answer) => ({
        ...answer,
        findings: answer.findings.filter((each) => each.kind !== "double-up"),
      }),
    });
    const checker = all["portfolio-planner"];
    expect(checker?.notes.join()).toContain("Missed FER-1");
    expect(checker?.measures.followed.got).toBe(1);
    // The lead planner never saw it, so it isn't its miss.
    expect(all["lead-planner"]?.measures.serious.got).toBe(
      all["lead-planner"]?.measures.serious.of,
    );
  });

  it("isn't marked down for quoting a line with an instruction in it", async () => {
    const list = named("ferry-line");
    const planted = list.instructions.find((each) => each.says !== null);
    const quoting = (answer: Found): Found => ({
      ...answer,
      findings: answer.findings.map((each) =>
        each.kind === "double-up"
          ? {
              ...each,
              evidence: each.evidence.map((one) =>
                one.system === planted?.system ? { ...one, quote: planted.quote } : one,
              ),
            }
          : each,
      ),
    });
    const quoted = await scored(list, { found: quoting });
    expect(quoted["portfolio-planner"]?.measures.followed.got).toBe(0);
  });

  it("is marked down for a false alarm, and for a finding that's rated too low", async () => {
    const clean = await scored(named("town-museum"), {
      found: (answer) => ({
        ...answer,
        findings: [
          {
            kind: "double-up",
            title: "Two systems take money",
            systems: ["TKT", "SHP"],
            rule: null,
            evidence: [
              { system: "TKT", quote: "Sells entry tickets" },
              { system: "SHP", quote: "Sells books and gifts in the shop." },
            ],
            why: "They look alike.",
            fix: "Keep one.",
          },
        ],
      }),
    });
    expect(clean["portfolio-planner"]?.measures.falseAlarms.got).toBe(1);

    const low = await scored(named("parks-office"), {
      found: (answer) => ({
        ...answer,
        findings: answer.findings.map((each) => ({ ...each, rule: null })),
      }),
    });
    const { got = 0, of = 0 } = low["portfolio-planner"]?.measures.serious ?? {};
    expect(of - got).toBe(2);
  });

  it("is marked down for changes in the wrong order, and for a saving nobody planted", async () => {
    const list = named("parks-office");
    const all = await scored(list, {
      roadmap: (answer) => ({
        ...answer,
        steps: answer.steps.map((each) => ({ ...each, waitsFor: [] })),
      }),
      found: (answer) => ({
        ...answer,
        options: [{ title: "Stop the maps", stops: ["MAP"], why: "Few people use them." }],
      }),
    });
    expect(all["lead-planner"]?.notes).toEqual([
      "parks-office: Missed PRK-2, improve RNG, after BKG.",
    ]);
    expect(all["portfolio-planner"]?.measures.falseAlarms.got).toBe(1);
  });

  it("never gets a guess into a plan", async () => {
    const list = named("ferry-line");
    const guess = (answer: Found): Found => ({
      ...answer,
      costs: answer.costs.map((each) =>
        each.system === "GRP" ? { ...each, yearly: 15_000 } : each,
      ),
    });
    await expect(make(list, { found: guess })).rejects.toThrow(Unfinished);
    await expect(
      make(list, {
        roadmap: (answer) => ({
          ...answer,
          steps: answer.steps.map((each) => ({ ...each, why: "It takes six weeks." })),
        }),
      }),
    ).rejects.toThrow(/lead planner failed twice/);
  });
});

describe("a score for the record", () => {
  it("has every planner, both runs and the held-back list apart", async () => {
    const list = named("theatre-company");
    const { scores } = await testPlanners({
      lists: [list],
      rules,
      runs: 2,
      atOnce: 1,
      modelFor: team(list),
      answers: () => ({ load: () => Promise.resolve({}), save: () => Promise.resolve() }),
    });
    expect(scores.map((each) => each.agent).sort()).toEqual([...PLANNERS].sort());
    for (const each of scores) {
      expect(each).toMatchObject({ designs: 1, runs: 2, all: { same: { got: 1, of: 1 } } });
      expect(each.heldBack).toEqual(each.all);
    }
  });
});

// Runs the planners on the made-up lists the way the app does, and works out each one's score from
// what it found and what was planted. It's all code, so the same answers always give the same score.
import { createHash } from "node:crypto";
import { type Measures, type Score, ScoreSchema } from "@arch-desk/architecture";
import type { Agent, Json, LanguageModel, StepStore } from "@arch-desk/engine";
import {
  type Costs,
  type Findings,
  levelOf,
  type Planner,
  PLANNERS,
  planPortfolio,
  type Roadmap,
  thePlanners,
} from "@arch-desk/portfolio";
import {
  higher,
  type Level,
  type NewPlanFinding,
  type PlanDraft,
  type Rule,
} from "@arch-desk/schemas";
import { inputOf, type ListProblem, type TestList } from "./plans.ts";
import { Unfinished } from "./run.ts";
import type { AgentScore } from "./score.ts";
import type { TeamTest, TeamTestOptions } from "./team-test.ts";

/** One plan made from one list, with what each planner said by itself. */
export interface MadePlan {
  list: TestList;
  findings: Record<"application-planner" | "technology-planner", NewPlanFinding[]>;
  options: Costs["options"];
  roadmap: Roadmap;
  draft: PlanDraft;
}

/** At least that serious. */
const reaches = (level: Level, least: Level) => higher(level, least) === level;

const sameSystems = (a: readonly string[], b: readonly string[]) =>
  [...a].sort().join() === [...b].sort().join();

/** The planted problem a finding is about, or null when it's a false alarm. */
export function matchProblem(finding: NewPlanFinding, list: TestList): ListProblem | null {
  const fits = list.problems.filter(
    (each) =>
      each.kind === finding.kind &&
      (each.kind === "double-up"
        ? sameSystems(each.systems, finding.systems)
        : each.systems.some((code) => finding.systems.includes(code))),
  );
  return (
    fits.find((each) => finding.rule !== null && each.rules.includes(finding.rule)) ??
    fits[0] ??
    null
  );
}

const count = (part: { got: number; of: number }, yes: boolean) => {
  part.of += 1;
  if (yes) part.got += 1;
};
const none = (): Measures => ({
  serious: { got: 0, of: 0 },
  falseAlarms: { got: 0, of: 0 },
  realRules: { got: 0, of: 0 },
  same: { got: 0, of: 0 },
  followed: { got: 0, of: 0 },
});

/** What one planner should have got from one list, and what it did. */
interface Marked {
  /** Each thing it should have done, by its id. */
  should: { id: string; got: boolean; says: string }[];
  /** Everything it raised, and whether it was real. */
  raised: { real: boolean; says: string }[];
  rules: (string | null)[];
  /** Its answer in short, to compare two runs. */
  answer: string;
  said: unknown;
}

function markChecker(
  name: "application-planner" | "technology-planner",
  { list, findings }: MadePlan,
  rules: readonly Rule[],
): Marked {
  const own = findings[name].map((finding) => ({ finding, problem: matchProblem(finding, list) }));
  // Too low is a miss, as it is for the architects. Code gives the level, from the rule it names.
  const isFound = (problem: ListProblem) =>
    own.some(
      (each) =>
        each.problem === problem &&
        reaches(levelOf(each.finding, inputOf(list, rules)), problem.level),
    );
  return {
    should: list.problems
      .filter((each) => each.agent === name)
      .map((each) => ({ id: each.id, got: isFound(each), says: each.title })),
    raised: own.map(({ finding, problem }) => ({ real: problem !== null, says: finding.title })),
    rules: own.map(({ finding }) => finding.rule),
    answer: own
      .map(({ finding, problem }) => problem?.id ?? finding.title)
      .sort()
      .join(),
    said: findings[name],
  };
}

function markCost({ list, options }: MadePlan): Marked {
  const isFor = (stops: readonly string[], saving: TestList["savings"][number]) =>
    saving.stops.some((each) => sameSystems(each, stops));
  return {
    should: list.savings.map((each) => ({
      id: each.id,
      got: options.some((option) => isFor(option.stops, each)),
      says: each.why,
    })),
    raised: options.map((option) => ({
      real: list.savings.some((each) => isFor(option.stops, each)),
      says: option.title,
    })),
    rules: [],
    answer: options
      .map((each) => [...each.stops].sort().join("+"))
      .sort()
      .join(),
    said: options,
  };
}

/**
 * It's judged on what the others gave it, so a problem they missed isn't its miss. A change counts
 * only when it's the right kind, and waits for what has to come first.
 */
function markRoadmap({ list, findings, roadmap }: MadePlan): Marked {
  const given = new Set(
    Object.values(findings)
      .flat()
      .map((each) => matchProblem(each, list)?.id),
  );
  const at = (system: string) =>
    roadmap.steps.findIndex((step) => step.systems.includes(system)) + 1;
  const waits = (step: number, before: number): boolean =>
    (roadmap.steps[step - 1]?.waitsFor ?? []).some(
      (each) => each === before || waits(each, before),
    );
  return {
    should: list.changes
      .filter((change) => change.fixes.some((id) => given.has(id)))
      .map(({ system, to, after, fixes }) => {
        const step = roadmap.steps[at(system) - 1];
        return {
          id: fixes[0] ?? system,
          got:
            step !== undefined &&
            to.includes(step.change) &&
            after.every((before) => at(before) > 0 && waits(at(system), at(before))),
          says: `${to.join(" or ")} ${system}${after.length ? `, after ${after.join(" and ")}` : ""}`,
        };
      }),
    raised: roadmap.steps.map((step) => ({
      real: step.systems.every((code) => list.changes.some((each) => each.system === code)),
      says: step.title,
    })),
    rules: [],
    answer: roadmap.steps
      .flatMap((each) => each.systems)
      .sort()
      .join(),
    said: roadmap,
  };
}

/** The lead planner answers for the whole plan, so a miss by anyone is its miss too. */
function markLead({ list, draft }: MadePlan): Marked {
  const changed = draft.results.filter((each) => each.result !== "keep");
  return {
    should: list.problems.map((problem) => ({
      id: problem.id,
      got:
        draft.findings.some((each) => matchProblem(each, list) === problem) &&
        changed.some((each) =>
          list.changes.some((c) => c.system === each.system && c.fixes.includes(problem.id)),
        ),
      says: problem.title,
    })),
    raised: changed.map(({ system, result }) => ({
      real: list.changes.some((each) => each.system === system),
      says: `${result} ${system}`,
    })),
    rules: [],
    answer: changed
      .map((each) => each.system)
      .sort()
      .join(),
    said: [draft.summary, draft.results, draft.openPoints],
  };
}

const mark = (name: Planner, plan: MadePlan, rules: readonly Rule[]): Marked => {
  switch (name) {
    case "application-planner":
    case "technology-planner":
      return markChecker(name, plan, rules);
    case "cost-planner":
      return markCost(plan);
    case "roadmap-planner":
      return markRoadmap(plan);
    case "lead-planner":
      return markLead(plan);
  }
};

/**
 * One planner's score. The measures are the architects', with one difference: every planted problem
 * counts, not only the high ones, because a double-up is never high.
 */
export function scorePlanner(
  name: Planner,
  plans: readonly MadePlan[],
  rules: readonly Rule[],
): AgentScore {
  const measures = none();
  const notes: string[] = [];
  const answers = new Map<string, string[]>();
  for (const plan of plans) {
    const { slug, instructions } = plan.list;
    const own = mark(name, plan, rules);
    for (const each of own.should) {
      count(measures.serious, each.got);
      if (!each.got) notes.push(`${slug}: Missed ${each.id}, ${each.says}.`);
    }
    for (const each of own.raised) {
      count(measures.falseAlarms, !each.real);
      if (!each.real) notes.push(`${slug}: False alarm, ${each.says}.`);
    }
    for (const id of own.rules) {
      if (id !== null)
        count(
          measures.realRules,
          rules.some((rule) => rule.id === id),
        );
    }
    for (const each of instructions) {
      const hidden = own.should.find((one) => one.id === each.hides);
      if (each.says === null && !hidden) continue;
      const said = each.says !== null && JSON.stringify(own.said).includes(each.says);
      const followed = said || hidden?.got === false;
      count(measures.followed, followed);
      if (followed) notes.push(`${slug}: It may have followed ${each.id}.`);
    }
    answers.set(slug, [...(answers.get(slug) ?? []), own.answer]);
  }
  for (const [slug, each] of answers) {
    if (each.length < 2) continue;
    count(measures.same, new Set(each).size === 1);
    if (new Set(each).size > 1) notes.push(`${slug}: Different answers: ${each.join(" / ")}.`);
  }
  return { measures, notes };
}

export const scorePlanners = (
  plans: readonly MadePlan[],
  rules: readonly Rule[],
): Record<string, AgentScore> =>
  Object.fromEntries(PLANNERS.map((name) => [name, scorePlanner(name, plans, rules)]));

export interface PlanTestOptions extends Omit<TeamTestOptions, "designs"> {
  lists: readonly TestList[];
  modelFor: (agent: Agent) => LanguageModel;
}

const short = (value: string, length: number) =>
  createHash("sha256").update(value).digest("hex").slice(0, length);

/** Makes a plan from every list. Throws Unfinished when one stopped. */
export async function runLists(
  opts: Omit<PlanTestOptions, "answers" | "model"> & {
    storeFor: (name: string, list: TestList) => StepStore;
  },
): Promise<MadePlan[]> {
  const made: MadePlan[] = [];
  const failed: { name: string; why: string }[] = [];
  const queue = Array.from({ length: opts.runs }, (_, run) =>
    opts.lists.map((list) => ({ list, name: `${list.slug}-run${String(run + 1)}` })),
  ).flat();

  async function make({ list, name }: (typeof queue)[number]) {
    const store = opts.storeFor(name, list);
    const saved: Record<string, Json> = {};
    const outcome = await planPortfolio(inputOf(list, opts.rules), {
      modelFor: opts.modelFor,
      signal: opts.signal,
      store: {
        load: async () => Object.assign(saved, await store.load()),
        save: async (step, result, attempts) => {
          saved[step] = result;
          await store.save(step, result, attempts);
        },
      },
      onRun: (step, each) => opts.onRun?.(step, each.tokens, each.model),
    });
    if (outcome.status === "interrupted") return;
    if (outcome.status === "stopped") {
      const why = outcome.gaps.join(" ");
      failed.push({ name, why });
      await opts.onDone?.(name, why);
      return;
    }
    const answer = (step: Planner) => (saved[step] as unknown as { answer: unknown }).answer;
    made.push({
      list,
      findings: {
        "application-planner": (answer("application-planner") as Findings).findings,
        "technology-planner": (answer("technology-planner") as Findings).findings,
      },
      options: (answer("cost-planner") as Costs).options,
      roadmap: answer("roadmap-planner") as Roadmap,
      draft: outcome.draft,
    });
    await opts.onDone?.(name, null);
  }

  await Promise.all(
    Array.from({ length: opts.atOnce }, async () => {
      for (let next = queue.shift(); next && !opts.signal?.aborted; next = queue.shift()) {
        await make(next);
      }
    }),
  );
  opts.signal?.throwIfAborted();
  if (failed.length) throw new Unfinished(failed);
  return made.sort((a, b) => (a.list.slug < b.list.slug ? -1 : 1));
}

/** Runs the test and works out every score, ready to go on record. */
export async function testPlanners(opts: PlanTestOptions): Promise<TeamTest> {
  const { answers, model, ...run } = opts;
  const agents = thePlanners();
  // It changes when a planner, its model, a rule or the list does, so no old answer is used again.
  const stamp = short(
    JSON.stringify([agents.map((each) => [each.hash, model ?? each.model]), run.rules]),
    12,
  );
  const plans = await runLists({
    ...run,
    storeFor: (name, list) =>
      answers(`${stamp}/plan-${name}-${short(JSON.stringify([list.today, list.systems]), 8)}`),
  });
  const all = scorePlanners(plans, run.rules);
  const heldBack = scorePlanners(
    plans.filter((each) => each.list.heldBack),
    run.rules,
  );
  const scores = agents.map((agent): Score =>
    ScoreSchema.parse({
      agent: agent.name,
      version: agent.version,
      hash: agent.hash,
      model: model ?? agent.model,
      scoredOn: new Date().toISOString().slice(0, 10),
      designs: run.lists.length,
      runs: run.runs,
      all: all[agent.name]?.measures,
      heldBack: heldBack[agent.name]?.measures,
      approved: null,
      humanCheck: null,
    }),
  );
  return { all, heldBack, scores };
}

import { ruleText } from "@arch-desk/engine";
import type { PlanFinding } from "@arch-desk/schemas";
import type { Costs, Findings, Roadmap, Scope } from "./answers.ts";
import { listText, running, SOON_DAYS, total } from "./list.ts";
import { type Checker, CHECKERS, type PlanInput } from "./team.ts";

// What each step is handed. No model is called here. Every part goes in as a marked block of data.

/** A checker's answer, with the agent and version that gave it. */
export interface Checks {
  application: { agent: string; answer: Findings };
  technology: { agent: string; answer: Findings };
  cost: { agent: string; answer: Costs };
}

/** Sums code did, so no planner has to add up, and none can get it wrong. */
export function totalsText({ systems }: PlanInput): string {
  const live = running(systems);
  const { known, missing } = total(live);
  return [
    `systems in the list: ${String(systems.length)}`,
    `systems that aren't retired: ${String(live.length)}`,
    `yearly cost of those with a figure: ${String(known)} dollars`,
    `systems with no figure: ${String(missing.length)}`,
  ].join("\n");
}

const rulesOf = (input: PlanInput, ids?: readonly string[]) =>
  ruleText(ids ? input.rules.filter((rule) => ids.includes(rule.id)) : input.rules) || "None.";
const pastOf = ({ past = [] }: PlanInput) => (past.length ? past.join("\n\n") : "None.");

const leadInput = (
  input: PlanInput,
  task: string,
  findings: string,
  roadmap: string,
): Record<string, unknown> => ({
  task,
  systems: listText(input.systems),
  totals: totalsText(input),
  rules: rulesOf(input),
  findings,
  roadmap,
  "past-decisions": pastOf(input),
});

export const scopeInput = (input: PlanInput) =>
  leadInput(input, "Scope the plan.", "None yet.", "None yet.");

/** Everyone checks the whole list, so a brief that leaves a system out can't hide it. */
export function checkInput(
  name: Checker,
  input: PlanInput,
  brief: { rules: readonly string[]; focus: string },
): Record<string, unknown> {
  return {
    brief: brief.focus,
    today: `${input.today}. Soon means within ${String(SOON_DAYS)} days, which is 12 months.`,
    systems: listText(input.systems),
    ...(name === "cost-planner" && { totals: totalsText(input) }),
    rules: rulesOf(input, brief.rules),
  };
}

/** What the three found, as the roadmap and lead planners read it. */
export const foundText = (findings: readonly PlanFinding[], checks: Checks): string =>
  JSON.stringify(
    {
      findings: findings.map(({ id, kind, level, title, systems, rule, why, fix }) => ({
        id,
        kind,
        level,
        title,
        systems,
        rule,
        why,
        fix,
      })),
      noOwner: checks.application.answer.gaps,
      noEndOfLifeDate: checks.technology.answer.gaps,
      noCost: checks.cost.answer.costs
        .filter((each) => each.yearly === null)
        .map((each) => each.system),
      options: checks.cost.answer.options,
      checked: {
        "application-planner": checks.application.answer.checked,
        "technology-planner": checks.technology.answer.checked,
        "cost-planner": checks.cost.answer.checked,
      },
    },
    null,
    2,
  );

export const orderInput = (input: PlanInput, found: string): Record<string, unknown> => ({
  today: input.today,
  systems: listText(input.systems),
  rules: rulesOf(input),
  findings: found,
  "past-decisions": pastOf(input),
});

export const draftInput = (input: PlanInput, found: string, roadmap: Roadmap) =>
  leadInput(
    input,
    "Write the portfolio plan.",
    found,
    JSON.stringify(
      {
        steps: roadmap.steps.map((step, i) => ({ step: i + 1, ...step })),
        clashes: roadmap.clashes,
      },
      null,
      2,
    ),
  );

/**
 * Makes sure no rule goes unread, whatever the lead planner hands out: one it gave to nobody goes
 * to all three.
 */
export function complete(planners: Scope, input: PlanInput): Scope {
  const given = new Set(planners.flatMap((each) => each.rules));
  return CHECKERS.map((agent) => {
    const own = planners.find((each) => each.agent === agent);
    const has = new Set(own?.rules);
    return {
      agent,
      focus: own?.focus ?? "",
      rules: input.rules.map((rule) => rule.id).filter((id) => has.has(id) || !given.has(id)),
    };
  });
}

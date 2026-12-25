import { ruleText } from "@arch-desk/engine";
import type { PlanFinding } from "@arch-desk/schemas";
import type { Found, Roadmap } from "./answers.ts";
import { listText, running, SOON_DAYS, total } from "./list.ts";
import type { PlanInput } from "./team.ts";

// What each step is handed. No model is called here. Every part goes in as a marked block of data.

/** What the portfolio planner found, with the agent and version that found it. */
export interface Checks {
  agent: string;
  answer: Found;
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

const rulesOf = (input: PlanInput) => ruleText(input.rules) || "None.";
const pastOf = ({ past = [] }: PlanInput) => (past.length ? past.join("\n\n") : "None.");

export const checkInput = (input: PlanInput) => ({
  today: `${input.today}. Soon means within ${String(SOON_DAYS)} days, which is 12 months.`,
  systems: listText(input.systems),
  totals: totalsText(input),
  rules: rulesOf(input),
});

/** What was found, as the lead planner reads it. */
export const foundText = (
  findings: readonly PlanFinding[],
  { answer: { noOwner, noEndOfLife, costs, options, checked } }: Checks,
): string =>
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
      noOwner,
      noEndOfLifeDate: noEndOfLife,
      noCost: costs.filter((each) => each.yearly === null).map((each) => each.system),
      options,
      checked,
    },
    null,
    2,
  );

const leadInput = (input: PlanInput, task: string, findings: string, roadmap: string) => ({
  task,
  today: input.today,
  systems: listText(input.systems),
  totals: totalsText(input),
  rules: rulesOf(input),
  findings,
  roadmap,
  "past-decisions": pastOf(input),
});

export const orderInput = (input: PlanInput, found: string) =>
  leadInput(input, "Order the changes.", found, "None yet.");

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

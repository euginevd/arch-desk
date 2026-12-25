import { fileURLToPath } from "node:url";
import { type Agent, loadTeam, resolveAgent, type Team, withPicks } from "@arch-desk/engine";
import type { Rule, System } from "@arch-desk/schemas";

// The two planners, and what they're given (docs/planners.md 1 and 2).

export const LEAD = "lead-planner";
/** Checks the whole list by itself, so the one who writes the plan isn't the one who found it. */
export const CHECKER = "portfolio-planner";

export const PLANNERS = [LEAD, CHECKER] as const;
export type Planner = (typeof PLANNERS)[number];

/** What each one does, in a line, for the people who use the app. */
export const DOES: Record<Planner, string> = {
  "lead-planner": "Puts the changes in order and writes the plan.",
  "portfolio-planner": "Owners, double-ups, old technology and costs.",
};

/** The four the portfolio planner and the lead took over from. Saved plans still name them. */
export const RETIRED: Record<string, string> = {
  "application-planner": "Every application, its owner and any double-ups.",
  "technology-planner": "Technical debt and what is reaching end of life.",
  "cost-planner": "What each system costs to run and change.",
  "roadmap-planner": "The order of change across projects.",
};

/** What a plan is made from. All of it is data: an instruction inside is only text. */
export interface PlanInput {
  systems: readonly System[];
  /** Files in the list that couldn't be read. They go in the plan as gaps. */
  problems: readonly string[];
  rules: readonly Rule[];
  /** The day the plan was asked for, so a restart gives the same answer. */
  today: string;
  /** Why an earlier plan was sent back, in the reviewer's words. */
  past?: readonly string[];
}

let team: Team | null = null;
/** The team in this folder, at the versions the install picked. Read once, as the app starts. */
export const portfolioTeam = (): Team =>
  (team ??= withPicks(loadTeam(fileURLToPath(new URL("../", import.meta.url)))));

export const planner = (name: Planner, version?: string): Agent =>
  resolveAgent(portfolioTeam(), name, version);

/** Both, at their current versions. The lead planner is first. */
export const thePlanners = (): Agent[] => PLANNERS.map((name) => planner(name));

import { fileURLToPath } from "node:url";
import { type Agent, loadTeam, resolveAgent, type Team, withPicks } from "@arch-desk/engine";
import type { PlanFindingKind, Rule, System } from "@arch-desk/schemas";

// The five planners, and what they're given (docs/planners.md 1 and 2).

export const LEAD = "lead-planner";
export const ROADMAP = "roadmap-planner";

/** The three who check the list. They work at the same time, and never see each other's answers. */
export const CHECKERS = ["application-planner", "technology-planner", "cost-planner"] as const;
export type Checker = (typeof CHECKERS)[number];
export type Planner = Checker | typeof LEAD | typeof ROADMAP;
export const PLANNERS: readonly Planner[] = [LEAD, ...CHECKERS, ROADMAP];

/** What each one does, in a line, for the people who use the app. */
export const DOES: Record<Planner, string> = {
  "lead-planner": "Joins the answers into one draft plan.",
  "application-planner": "Every application, its owner and any double-ups.",
  "technology-planner": "Technical debt and what is reaching end of life.",
  "cost-planner": "What each system costs to run and change.",
  "roadmap-planner": "The order of change across projects.",
};

/** The findings each one may raise. The cost planner compares options instead. */
export const RAISES: Record<Exclude<Checker, "cost-planner">, readonly PlanFindingKind[]> = {
  "application-planner": ["double-up"],
  "technology-planner": ["technical-debt", "end-of-life"],
};

/** What a plan is made from. All of it is data: an instruction inside is only text. */
export interface PlanInput {
  systems: readonly System[];
  /** Files in the list that couldn't be read. They go in the plan as gaps. */
  problems: readonly string[];
  rules: readonly Rule[];
  /** The day the plan was asked for, so a restart gives the same answer. */
  today: string;
  /** Why an earlier plan was sent back, in the architect's words. */
  past?: readonly string[];
}

let team: Team | null = null;
/** The team in this folder, at the versions the install picked. Read once, as the app starts. */
export const portfolioTeam = (): Team =>
  (team ??= withPicks(loadTeam(fileURLToPath(new URL("../", import.meta.url)))));

export const planner = (name: Planner, version?: string): Agent =>
  resolveAgent(portfolioTeam(), name, version);

/** All five, at their current versions. The lead planner is first. */
export const thePlanners = (): Agent[] => PLANNERS.map((name) => planner(name));

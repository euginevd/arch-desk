import { type Agent, agentCalled } from "@arch-desk/engine";

// The two agents, and what each one does (docs/analysts.md 1). The one that runs the tests is never
// the one that judges the results. Pages call them the drafter and the tester.

export const DRAFTER = "lead-analyst";
export const TESTER = "test-analyst";
export const ANALYSTS = [DRAFTER, TESTER] as const;
export type Analyst = (typeof ANALYSTS)[number];

/** The drafter's other jobs. Each one gets only its own parts of the work. Only the fixes get to
 * read the code. */
export type DrafterJob = "choose-tests" | "propose-fixes" | "match-controls" | "check-suppliers";

/** What each one does, in a line, for the people who use the app. */
export const DOES: Record<Analyst, string> = {
  [DRAFTER]:
    "Plans the tests, reads the results, suggests the fixes and drafts the go-live decision.",
  [TESTER]: "Runs the tests, and runs them again after each fix.",
};

/** What each one hands over. */
export const HANDS_OVER: Record<Analyst, string> = {
  [DRAFTER]:
    "The test plan, the fixes, and one draft decision with its controls, suppliers and evidence",
  [TESTER]: "What broke and what held, with the proof",
};

export const analyst = (name: Analyst, version?: string): Agent => agentCalled(name, version);

export const theAnalysts = (): Agent[] => ANALYSTS.map((name) => analyst(name));

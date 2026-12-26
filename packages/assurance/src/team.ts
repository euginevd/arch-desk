import { type Agent, agentCalled } from "@arch-desk/engine";

// The analysts, and what each one does (docs/analysts.md 1).

export const ANALYSTS = [
  "lead-analyst",
  "test-analyst",
  "remediation-analyst",
  "control-matcher",
  "supplier-checker",
] as const;
export type Analyst = (typeof ANALYSTS)[number];

/** What each one does, in a line, for the people who use the app. */
export const DOES: Record<Analyst, string> = {
  "lead-analyst": "Compares what was built with the design, and drafts the go-live decision.",
  "test-analyst": "Tests the system against the design's threats, and again after each fix.",
  "remediation-analyst": "Works out a fix and a guardrail for each confirmed finding.",
  "control-matcher": "Matches the findings to the controls they affect.",
  "supplier-checker": "Checks the suppliers the design names against the published rules.",
};

/** What each one hands over. */
export const HANDS_OVER: Record<Analyst, string> = {
  "lead-analyst":
    "One draft go-live decision, linked to its tests, controls, suppliers and evidence",
  "test-analyst": "What broke and what held, with the proof",
  "remediation-analyst": "A fix and a guardrail, for the requester to make",
  "control-matcher": "Each control the findings affect, and why",
  "supplier-checker": "Each supplier, and what the design leaves out about it",
};

export const analyst = (name: Analyst, version?: string): Agent => agentCalled(name, version);

export const theAnalysts = (): Agent[] => ANALYSTS.map((name) => analyst(name));

import { fileURLToPath } from "node:url";
import {
  type Agent,
  loadTeam,
  resolveAgent,
  type Team as Loaded,
  withPicks,
} from "@arch-desk/engine";

// The analysts, and what each one does (docs/analysts.md 1).

export const ANALYSTS = ["lead-analyst", "test-analyst", "remediation-analyst"] as const;
export type Analyst = (typeof ANALYSTS)[number];

/** The lead analyst's other jobs. Each one gets only its own parts of the work, and no tool. */
export type LeadJob = "match-controls" | "check-suppliers";

/** What each one does, in a line, for the people who use the app. */
export const DOES: Record<Analyst, string> = {
  "lead-analyst":
    "Compares what was built with the design, checks the controls and suppliers, and drafts the go-live decision.",
  "test-analyst": "Tests the system against the design's threats, and again after each fix.",
  "remediation-analyst": "Works out a fix and a guardrail for each confirmed finding.",
};

/** What each one hands over. */
export const HANDS_OVER: Record<Analyst, string> = {
  "lead-analyst":
    "One draft go-live decision, linked to its tests, controls, suppliers and evidence",
  "test-analyst": "What broke and what held, with the proof",
  "remediation-analyst": "A fix and a guardrail, for the requester to make",
};

let team: Loaded | null = null;
/** The team in this folder, at the versions the install picked. Read once, as the app starts. */
const assuranceTeam = (): Loaded =>
  (team ??= withPicks(loadTeam(fileURLToPath(new URL("../", import.meta.url)))));

export const analyst = (name: Analyst, version?: string): Agent =>
  resolveAgent(assuranceTeam(), name, version);

export const theAnalysts = (): Agent[] => ANALYSTS.map((name) => analyst(name));

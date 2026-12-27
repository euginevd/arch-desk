import { readFileSync } from "node:fs";
import { type Agent, AGENTS_FOLDER, loadKept } from "@arch-desk/engine";
import { analyst, ANALYSTS, DOES } from "./team.ts";

// The agents that don't work on go-live reviews any more: the six from before the analysts, and the
// three analysts whose work the drafter took over. They never run again. Saved reviews name them, so each
// one's files stay readable, exactly as they were released.

const FOLDER = `${AGENTS_FOLDER}retired/`;

/** What each one did, in a line, as its card said. */
const DID: Record<string, string> = {
  mapper: "Mapped the system from its repository: its agents, tools, data and access.",
  "threat-modeller": "Turned the system map into threats, each with the tests that would show it.",
  reviewer: "Ran the fixed tests and proposed a go-live decision.",
  fixer: "Drafted a fix and a guardrail for each confirmed finding.",
  "compliance-mapper": "Matched findings and fixes to the checked control table.",
  "design-reviewer": "Reviewed a system that had a repository and no test endpoint.",
  "compliance-analyst": "Matched the findings to the controls they affect.",
  "remediation-analyst": "Worked out a fix and a guardrail for each confirmed finding.",
  "risk-analyst": "Checked the suppliers the design names against the published rules.",
};
export const RETIRED = Object.keys(DID);

/** The hash of every released version, as the lock had it when they were retired. */
export const retiredLock = (): Record<string, Record<string, string>> =>
  Object.fromEntries(
    Object.entries(
      JSON.parse(readFileSync(`${FOLDER}agents.lock.json`, "utf8")) as Record<
        string,
        Record<string, string>
      >,
    ).filter(([name]) => RETIRED.includes(name)),
  );

export interface ReadAgent {
  name: string;
  version: string;
  does: string;
  /** True for one that has been replaced and never runs. */
  retired: boolean;
  agent: Agent;
}

/** The agent a saved review names, such as "reviewer" and "1.0.0". Null when it was never kept. */
export function readAgent(name: string, version: string): ReadAgent | null {
  const current = ANALYSTS.find((each) => each === name);
  try {
    if (current) {
      const agent = analyst(current, version);
      return { name, version, does: DOES[current], retired: false, agent };
    }
    // Only names and versions in the lock are ever opened, so nothing else can be a path.
    const lock = retiredLock();
    if (!Object.hasOwn(lock, name) || !Object.hasOwn(lock[name] ?? {}, version)) return null;
    const agent = loadKept(`${FOLDER}${name}/${version}`, name);
    return { name, version, does: DID[name] ?? "", retired: true, agent };
  } catch {
    return null;
  }
}

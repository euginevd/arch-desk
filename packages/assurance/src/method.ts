import { agentWords } from "@arch-desk/schemas";
import { analyst, type Analyst, ANALYSTS, DOES, HANDS_OVER } from "./team.ts";
import { TEST_IDS, TESTS_VERSION } from "./tests.ts";
import type { Sub, Team } from "./trace.ts";

// The method's version: how a go-live review works, in code. Every review records it, and each step
// records its agent's own version, so two reviews can be compared.

export const METHOD = {
  version: "1.3.0",
  changelog: [
    {
      version: "1.3.0",
      date: "2026-12-26",
      note: "Two agents. The drafter (lead analyst) also chooses the tests and proposes the fixes, and the tester (test analyst) only runs them. The remediation analyst is retired.",
    },
    {
      version: "1.2.0",
      date: "2026-12-25",
      note: "The lead analyst matches the controls and checks the suppliers. The compliance and risk analysts are retired.",
    },
    {
      version: "1.1.0",
      date: "2026-12-24",
      note: "The risk analyst checks the suppliers the signed design names, before the decision is drafted.",
    },
    {
      version: "1.0.0",
      date: "2026-12-23",
      note: "Four analysts take over. A review starts from a signed design, and its tests come from that design's threats.",
    },
    {
      version: "0.7.0",
      date: "2026-12-05",
      note: "The last version with the six earlier agents.",
    },
  ],
};

/** Where each analyst works in the method, and the color of its team. */
const PLACE: Record<Analyst, { steps: Sub[]; teams: Team[] }> = {
  "lead-analyst": {
    steps: [
      ...(["scope", "threat-model", "fix", "guardrail"] as const),
      ...(["map-controls", "check-suppliers", "sign-off"] as const),
    ],
    teams: ["white", "green"],
  },
  "test-analyst": { steps: ["test", "retest"], teams: ["red", "purple"] },
};

export const analystLabel = (name: Analyst) => {
  const words = agentWords(name);
  return words.charAt(0).toUpperCase() + words.slice(1);
};

/** The method as the Testing agents page shows it. The accuracy scores haven't been run yet. */
export const methodView = () => ({
  ...METHOD,
  tests: { version: TESTS_VERSION, count: TEST_IDS.length },
  cards: ANALYSTS.map((name) => {
    const { version, changelog, tools, limits } = analyst(name);
    return {
      id: name,
      name: analystLabel(name),
      version,
      changelog,
      job: DOES[name],
      ...PLACE[name],
      tools,
      output: HANDS_OVER[name],
      limits: { maxSteps: limits.steps, maxOutputTokens: limits.outputTokens },
      evals: null,
    };
  }),
});

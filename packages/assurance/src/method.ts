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
      note: "The control matcher and the supplier checker are agents of their own. The lead analyst did both jobs before.",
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
    steps: ["scope", "sign-off"],
    teams: ["white"],
  },
  "test-analyst": { steps: ["threat-model", "test", "retest"], teams: ["red", "purple"] },
  "remediation-analyst": { steps: ["fix", "guardrail"], teams: ["green"] },
  "control-matcher": { steps: ["map-controls"], teams: ["white"] },
  "supplier-checker": { steps: ["check-suppliers"], teams: ["white"] },
};

export const analystLabel = (name: Analyst) => {
  const words = name.replaceAll("-", " ");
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

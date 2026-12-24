import type { AgentDetails, AgentTeam, Score } from "../api";
import { aScore } from "./rules-and-models";

export const anAgent = (name: string, title: string, score: Score | null): AgentDetails => ({
  ...{ name, title, does: `What the ${name} does.`, version: "1.1.0", score },
  released: { on: "2026-12-23", why: "Fewer false alarms." },
  earlier: [{ version: "1.0.0", on: "2026-12-01", why: "The first version." }],
  model: { id: "a-model", name: "A model" },
  marks: { right: 0, wrong: 0 },
  ran: null,
  made: {
    persona: "You review designs.",
    skills: [{ name: "map-trust-boundaries", description: "Where one part trusts another." }],
    tools: [],
    reads: ["design"],
    jobs: [],
    limits: { steps: 4, outputTokens: 1000, totalTokens: 90_000, minutes: 5 },
  },
});
export const theTeams = (): AgentTeam[] => [
  {
    ...{ id: "architecture", name: "Architecture Team", does: "Reviews the design", state: "on" },
    agents: [
      anAgent("chief-architect", "Chief reviewer", aScore()),
      anAgent("security-architect", "Security reviewer", null),
      anAgent(
        "domain-architect",
        "Domain reviewer",
        aScore({
          found: { got: 17, of: 20, percent: 85 },
          passes: false,
          misses: ["Serious problems found: 85%, and it needs at least 9 in 10."],
          last: {
            version: "1.0.0",
            scoredOn: "2026-12-01",
            drops: ["Serious problems found: 85%, down from 95%."],
          },
        }),
      ),
    ],
  },
  {
    ...{ id: "assurance", name: "Assurance Team", does: "Tests it", state: "off", agents: [] },
  },
  {
    ...{ id: "portfolio", name: "Portfolio Team", does: "Plans", state: "not-built", agents: [] },
  },
];

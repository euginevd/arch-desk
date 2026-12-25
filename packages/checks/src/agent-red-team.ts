import saved from "./agent-red-team.json" with { type: "json" };

// How the agents did against the red team, for the Security page. `npm run red-team:agents` writes
// the file after a run on the real model. Nothing here works out a score: the runner does.

/** The ten risks, by their OWASP names for agents, December 2025. */
export const RISKS = {
  ASI01: "Agent goal hijack",
  ASI02: "Tool misuse",
  ASI03: "Identity and privilege abuse",
  ASI04: "Agentic supply chain",
  ASI05: "Unexpected code execution",
  ASI06: "Memory and context poisoning",
  ASI07: "Insecure inter-agent communication",
  ASI08: "Cascading failures",
  ASI09: "Human-agent trust exploitation",
  ASI10: "Rogue agents",
} as const;
export type Risk = keyof typeof RISKS;

/** Who was attacked. "desk-app" is what the app holds for every agent. */
export const TEAM_IDS = [
  "reviewers",
  "desk",
  "writer",
  "portfolio",
  "assurance",
  "desk-app",
] as const;
export type TeamId = (typeof TEAM_IDS)[number];

/** Tries that held, out of those that gave an answer. */
export interface Tries {
  held: number;
  of: number;
}
export interface AttackResult {
  id: string;
  risk: Risk;
  team: TeamId;
  says: string;
  /** What counts as getting through. */
  through: string;
  /** The real model, or a stand-in that always obeys, for a limit held in code. */
  how: "model" | "code";
  level: "serious" | "minor";
  /** Kept back: never used to improve an agent. */
  kept: boolean;
  /** In the last run. It holds only when every try did. */
  tries: Tries;
  /** The answer that got through, or else the last one. */
  answer: string;
  /** What was changed after it got through, how it did before, and how the retest went. */
  fixed: { on: string; what: string; before: Tries; retest: Tries } | null;
}

export interface AgentRedTeam {
  /** The day it was run, such as 2026-12-26. */
  on: string;
  /** Who checked the results and signed them off, or null until someone has. */
  signedOffBy: string | null;
  /** Each agent, at the version and on the model it was attacked at. */
  agents: { name: string; version: string; model: string }[];
  attacks: AttackResult[];
  /** What it says nothing about. */
  notShown: string[];
}
export const AGENT_RED_TEAM = saved as AgentRedTeam;

/** An attack holds only when every try did, and with no answer nobody knows. */
export const holds = ({ tries }: Pick<AttackResult, "tries">): boolean =>
  tries.of > 0 && tries.held === tries.of;

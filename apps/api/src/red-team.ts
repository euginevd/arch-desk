import { theFive } from "@arch-desk/architecture";
import { theAnalysts } from "@arch-desk/assurance";
import { AGENT_RED_TEAM, type AgentRedTeam, RISKS } from "@arch-desk/checks";
import { type Agent, type ModelChoice, modelIdFor } from "@arch-desk/engine";
import { thePlanners } from "@arch-desk/portfolio";
import type { Db } from "./db.ts";
import { deskAssistant } from "./desk-agent.ts";
import { designWriter } from "./draft-writer.ts";
import { modelChoice } from "./model-choice.ts";
import type { On } from "./work.ts";

// How the agents did against the red team, for the Security page, and whether that still says
// anything about the agents running here. A new version or model hasn't been attacked yet.

export interface RedTeamView extends AgentRedTeam {
  risks: { id: string; name: string }[];
  /** Agents that aren't on the version and model that were attacked. */
  changed: { name: string; tested: string; now: string }[];
}

const running = (): Agent[] => [
  ...theFive(),
  ...thePlanners(),
  ...theAnalysts(),
  deskAssistant(),
  designWriter(),
];

export function changedSince(
  tested: AgentRedTeam["agents"],
  choice: ModelChoice,
  agents: readonly { name: string; version: string; model: string }[] = running(),
): RedTeamView["changed"] {
  const says = (each: { version: string; model: string }) => `${each.version} on ${each.model}`;
  return tested.flatMap((was) => {
    const agent = agents.find((each) => each.name === was.name);
    if (!agent) return [];
    const now = says({ version: agent.version, model: modelIdFor(agent, choice) });
    return now === says(was) ? [] : [{ name: was.name, tested: says(was), now }];
  });
}

export function redTeamRoutes(on: On, db: Db) {
  on("GET", "/red-team", "guardrails.manage", async (c) => {
    const view: RedTeamView = {
      ...AGENT_RED_TEAM,
      risks: Object.entries(RISKS).map(([id, name]) => ({ id, name })),
      changed: changedSince(AGENT_RED_TEAM.agents, await modelChoice(db, c.get("worker").orgId)),
    };
    return c.json(view);
  });
}

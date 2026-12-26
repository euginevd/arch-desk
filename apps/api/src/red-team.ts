import { AGENT_RED_TEAM, type AgentRedTeam, RISKS } from "@arch-desk/checks";
import { type Agent, allAgents, type ModelChoice, modelIdFor } from "@arch-desk/engine";
import { JOBS } from "./catalogue.ts";
import type { Db } from "./db.ts";
import { modelChoice } from "./model-choice.ts";
import type { On } from "./work.ts";

// How the agents did against the red team, for the Security page, and whether that still says
// anything about the agents running here. A new version or model hasn't been attacked yet.

export interface RedTeamView extends AgentRedTeam {
  risks: { id: string; name: string }[];
  /** Agents that aren't on the version and model that were attacked. */
  changed: { name: string; tested: string; now: string }[];
}

/** Every agent, at the version running here. */
const running = (): Agent[] => [...allAgents().agents.values()].map((each) => each.current);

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
    const { orgId, features } = c.get("worker");
    // While AI testing is off, nothing of it shows, and that includes how its agents did.
    const off = features.includes("assurance-team")
      ? []
      : JOBS.flatMap((job) => (job.feature === "assurance-team" ? [job.name] : []));
    const agents = AGENT_RED_TEAM.agents.filter((each) => !off.includes(each.name));
    const view: RedTeamView = {
      ...AGENT_RED_TEAM,
      agents,
      attacks: AGENT_RED_TEAM.attacks.filter((each) => !off.length || each.team !== "assurance"),
      risks: Object.entries(RISKS).map(([id, name]) => ({ id, name })),
      changed: changedSince(agents, await modelChoice(db, orgId)),
    };
    return c.json(view);
  });
}

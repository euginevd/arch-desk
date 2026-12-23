import { resolveAgent, type Team } from "./load.ts";

// Going back to an earlier version of an agent without a new release of the app. The person who
// runs the install names the versions in its settings, as AGENT_VERSIONS, and starts it again:
//
//   AGENT_VERSIONS=security-architect@1.1.0,desk-assistant@1.0.0
//
// Any agent it doesn't name runs at its current version.

/** The versions a setting names, by agent. Throws when it can't be read. */
export function readPicks(text: string | undefined): Map<string, string> {
  const picks = new Map<string, string>();
  for (const each of (text ?? "").split(",").map((part) => part.trim())) {
    if (!each) continue;
    const [, name, version] = /^([a-z][a-z0-9-]*)@(\d+\.\d+\.\d+)$/.exec(each) ?? [];
    if (!name || !version) {
      throw new Error(`AGENT_VERSIONS: "${each}" isn't an agent and a version, like name@1.2.0.`);
    }
    if (picks.has(name)) throw new Error(`AGENT_VERSIONS names ${name} twice.`);
    picks.set(name, version);
  }
  return picks;
}

/** The team with those versions as its current ones. A version it doesn't have stops the start. */
export function withPicks(team: Team, text = process.env.AGENT_VERSIONS): Team {
  const agents = new Map(team.agents);
  for (const [name, version] of readPicks(text)) {
    const agent = agents.get(name);
    // Another team's. checkPicks looks for a name that's nobody's.
    if (agent) agents.set(name, { ...agent, current: resolveAgent(team, name, version) });
  }
  return { ...team, agents };
}

/** Refuses a name that no team has, so a typo can't leave the bad version running. */
export function checkPicks(known: readonly string[], text = process.env.AGENT_VERSIONS): string[] {
  const picks = [...readPicks(text)];
  const strange = picks.filter(([name]) => !known.includes(name)).map(([name]) => name);
  if (strange.length) {
    throw new Error(`AGENT_VERSIONS: There's no agent called ${strange.join(" or ")}.`);
  }
  return picks.map(([name, version]) => `${name}@${version}`);
}

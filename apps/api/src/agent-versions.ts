import { allAgents, checkPicks } from "@arch-desk/engine";

/**
 * Checks the versions the install picked in AGENT_VERSIONS, as the server and the engine start, and
 * says which they are. A version or a name that isn't there stops the start.
 */
export function startAgents(): void {
  const picked = checkPicks([...allAgents().agents.keys()]);
  if (picked.length) console.log(`Agents held at a version: ${picked.join(", ")}`);
}

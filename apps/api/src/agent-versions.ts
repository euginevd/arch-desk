import { theFive } from "@arch-desk/architecture";
import { METHOD } from "@arch-desk/assurance";
import { checkPicks } from "@arch-desk/engine";
import { PLANNERS } from "@arch-desk/portfolio";
import { DESK_ASSISTANT } from "./desk-agent.ts";
import { DESIGN_WRITER, FINDING_FIXER } from "./draft-writer.ts";

/**
 * Checks the versions the install picked in AGENT_VERSIONS, as the server and the engine start, and
 * says which they are. A version or a name that isn't there stops the start.
 */
export function startAgents(): void {
  const known = [
    ...theFive().map((agent) => agent.name),
    ...METHOD.cards.map((card) => card.id),
    ...PLANNERS,
    DESK_ASSISTANT,
    DESIGN_WRITER,
    FINDING_FIXER,
  ];
  const picked = checkPicks(known);
  if (picked.length) console.log(`Agents held at a version: ${picked.join(", ")}`);
}

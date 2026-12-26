import { theFive } from "@arch-desk/architecture";
import { ANALYSTS } from "@arch-desk/assurance";
import { checkPicks } from "@arch-desk/engine";
import { PLANNERS } from "@arch-desk/portfolio";
import { CASE_WRITER } from "./case-writer.ts";
import { DESK_ASSISTANT } from "./desk-agent.ts";
import { DESIGN_CHECKER, DESIGN_WRITER } from "./draft-writer.ts";
import { REQUEST_ADVISER } from "./request-adviser.ts";
import { REQUEST_HELPER } from "./request-helper.ts";

/**
 * Checks the versions the install picked in AGENT_VERSIONS, as the server and the engine start, and
 * says which they are. A version or a name that isn't there stops the start.
 */
export function startAgents(): void {
  const known = [
    ...theFive().map((agent) => agent.name),
    ...ANALYSTS,
    ...PLANNERS,
    DESK_ASSISTANT,
    DESIGN_WRITER,
    DESIGN_CHECKER,
    REQUEST_HELPER,
    REQUEST_ADVISER,
    CASE_WRITER,
  ];
  const picked = checkPicks(known);
  if (picked.length) console.log(`Agents held at a version: ${picked.join(", ")}`);
}

import { fileURLToPath } from "node:url";
import { type Agent, loadTeam, resolveAgent, type Team, withPicks } from "@arch-desk/engine";

// The assistant's own agent. It belongs to the app, not to a team: a team's five review work, and
// this one only answers the people who use the desk. Its folder has the same files as theirs.

/** Where the app's own agents are. */
export const APP_AGENTS = fileURLToPath(new URL("../agents/", import.meta.url));
export const DESK_ASSISTANT = "desk-assistant";

let agents: Team | null = null;
/** At the version the install picked. Read once, as the app starts. */
export const deskAssistant = (): Agent =>
  resolveAgent((agents ??= withPicks(loadTeam(APP_AGENTS))), DESK_ASSISTANT);

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { type Agent, loadTeam, resolveAgent, type Team } from "./load.ts";
import { withPicks } from "./pick.ts";

// Every agent the app has, in one folder. Each does one job, has its own instructions and versions,
// and is reused wherever that job comes up. No agent belongs to a team, or knows about another one.

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));

/** A coding agent's plugin is one file, with its agents in the folder above it. */
export const AGENTS_FOLDER = existsSync(at("../agents.lock.json"))
  ? at("../")
  : at("../../../../agents/");

let all: Team | null = null;
/** Every agent, at the versions the install picked. Read once, as the app starts. */
export const allAgents = (): Team => (all ??= withPicks(loadTeam(AGENTS_FOLDER)));

/** One agent, at its current version or the one that's named. */
export const agentCalled = (name: string, version?: string): Agent =>
  resolveAgent(allAgents(), name, version);

/** Only these agents, with every version of each. */
export const agentsCalled = (names: readonly string[]): Team => {
  const { folder, agents } = allAgents();
  return { folder, agents: new Map([...agents].filter(([name]) => names.includes(name))) };
};

let lock: Record<string, Record<string, string>> | null = null;
/** Whether this exact agent was released: its name, its version and the fingerprint of its files. */
export function wasReleased(ref: string, sha256: string): boolean {
  lock ??= JSON.parse(readFileSync(join(AGENTS_FOLDER, "agents.lock.json"), "utf8")) as NonNullable<
    typeof lock
  >;
  const [name = "", version = ""] = ref.split("@");
  const versions = Object.hasOwn(lock, name) ? lock[name] : undefined;
  return versions !== undefined && Object.hasOwn(versions, version) && versions[version] === sha256;
}

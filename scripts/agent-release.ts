/**
 * npm run agent:release -- <team>/<agent> <major|minor|patch> "what changed and why"
 * npm run agent:release -- <team>/<agent> first
 *
 * Releases the changes you've made to an agent's files as its next version. It sets the version
 * in agent.yaml, adds the line to CHANGELOG.md and keeps a copy to go back to. "first" releases
 * a new agent at the version it has. docs/architecture.md 3.1 says which level a change needs.
 */
import { fileURLToPath } from "node:url";
import { type Level, releaseAgent } from "../packages/engine/src/agents/index.ts";

const [target = "", level = "", why] = process.argv.slice(2);
const [, team, name] = /^([a-z0-9-]+)\/([a-z0-9-]+)$/.exec(target) ?? [];
if (!team || !name || !["first", "major", "minor", "patch"].includes(level)) {
  console.error(
    'Use: npm run agent:release -- <team>/<agent> <first|major|minor|patch> "what changed and why"',
  );
  process.exit(1);
}
try {
  const agent = releaseAgent({
    folder: fileURLToPath(new URL(`../teams/${team}`, import.meta.url)),
    name,
    level: level as Level,
    why,
    date: new Date().toISOString().slice(0, 10),
  });
  console.log(`Released ${agent.ref}.`);
} catch (error) {
  console.error((error as Error).message);
  process.exit(1);
}

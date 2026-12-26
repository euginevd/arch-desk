/**
 * npm run agent:release -- <agent> <major|minor|patch> "what changed and why"
 * npm run agent:release -- <agent> first
 *
 * Releases the changes you've made to an agent's files, in agents/<agent>, as its next version. It
 * sets the version in agent.yaml, adds the line to CHANGELOG.md and keeps a copy to go back to.
 * "first" releases a new agent at the version it has. docs/architecture.md 3.1 says which level a
 * change needs.
 */
import {
  AGENTS_FOLDER,
  type Level,
  loadTeam,
  releaseAgent,
} from "../packages/engine/src/agents/index.ts";

const [name = "", level = "", why] = process.argv.slice(2);
if (!/^[a-z][a-z0-9-]*$/.test(name) || !["first", "major", "minor", "patch"].includes(level)) {
  console.error(
    'Use: npm run agent:release -- <agent> <first|major|minor|patch> "what changed and why"',
  );
  process.exit(1);
}
const folder = AGENTS_FOLDER;
try {
  const agent = releaseAgent({
    folder,
    name,
    level: level as Level,
    why,
    date: new Date().toISOString().slice(0, 10),
  });
  console.log(`Released ${agent.ref}.`);
  const before = [...loadTeam(folder).agents.values()]
    .flatMap((each) => each.versions)
    .find((each) => each.name === name && each.version === agent.changelog[1]?.version);
  if (before?.mainHash === agent.mainHash) {
    console.log(
      `Its main work is the same as ${before.ref}'s, so that version's score still counts.`,
    );
  }
} catch (error) {
  console.error((error as Error).message);
  process.exit(1);
}

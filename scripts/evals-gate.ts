/**
 * npm run evals:gate
 *
 * Stops a version of an agent that has no accuracy score, or misses a pass mark
 * (docs/testing.md 3 and 4). It reads what's on record and calls no model, so it runs on every
 * pull request.
 */
import { architectureTeam, gate } from "../packages/architecture/src/index.ts";

const agents = [...architectureTeam().agents.values()].flatMap((each) => each.versions);
const { problems, waiting } = gate(agents);
for (const text of waiting) console.log(`Still to do: ${text}`);
for (const text of problems) console.error(text);
if (problems.length) process.exit(1);
console.log(`${String(agents.length)} agent versions pass.`);

/**
 * npm run method:lock
 *
 * Locks the method as it is now: what the code gives each agent, and the fixed tests. Refused
 * while something changed without a new version. An agent's own files are locked when it's
 * released: npm run agent:release.
 */
import { writeFileSync } from "node:fs";
import { METHOD, METHOD_LOCK } from "./index.ts";
import { lockFor, type Parts, testsSource, unbumped } from "./lock-check.ts";

const parts: Parts = {
  method: METHOD,
  code: METHOD.code,
  tests: { version: METHOD.tests.version, source: testsSource() },
};
const refusals = unbumped(parts, METHOD_LOCK);
if (refusals.length) {
  console.error(`Not locked:\n- ${refusals.join("\n- ")}`);
  process.exitCode = 1;
} else {
  const next = `${JSON.stringify(lockFor(parts), null, 2)}\n`;
  writeFileSync(new URL("./lock.json", import.meta.url), next);
  console.log(`Locked method ${METHOD.version}.`);
}

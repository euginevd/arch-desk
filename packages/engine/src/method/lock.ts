/**
 * npm run method:lock [-- --first]
 *
 * Locks the method as it is now: each card's and the fixed tests' version and fingerprint.
 * A card is locked at a new version only when its evals passed at that version (npm run eval).
 * --first locks a card that has never been locked, before its first eval run; the Agents page
 * then shows its evals as not run.
 */
import { writeFileSync } from "node:fs";
import { METHOD, METHOD_LOCK, RECORDED_EVALS } from "./index.ts";
import { checkLock, lockFor, type Parts, testsSource } from "./lock-check.ts";

const first = process.argv.includes("--first");
const parts: Parts = {
  method: METHOD,
  cards: METHOD.cards,
  tests: { version: METHOD.tests.version, source: testsSource() },
};
const next = lockFor(parts);
const refusals = checkLock(parts, METHOD_LOCK).filter(
  (problem) =>
    problem.includes("changed but") ||
    problem.includes("isn't semver") ||
    problem.includes("changelog"),
);

for (const card of METHOD.cards) {
  const locked = METHOD_LOCK.cards[card.id as keyof typeof METHOD_LOCK.cards] as
    { version: string } | undefined;
  if (locked?.version === card.version) continue;
  const run = RECORDED_EVALS[`${card.id}@${card.version}`];
  const fp = next.cards[card.id]?.fingerprint;
  if (run && run.fingerprint === fp && run.passed === run.total) continue;
  if (first && !locked) {
    console.log(`${card.id} ${card.version}: locked before its first eval run`);
    continue;
  }
  refusals.push(
    run
      ? `${card.id} ${card.version}: its evals ${run.fingerprint === fp ? `passed ${String(run.passed)} of ${String(run.total)}` : "ran on different content"}. Run npm run eval until they pass.`
      : `${card.id} ${card.version}: no eval run yet. Run npm run eval.`,
  );
}

if (refusals.length) {
  console.error(`Not locked:\n- ${refusals.join("\n- ")}`);
  process.exitCode = 1;
} else {
  writeFileSync(new URL("./lock.json", import.meta.url), `${JSON.stringify(next, null, 2)}\n`);
  console.log(`Locked method ${next.method.version}: ${JSON.stringify(next.method.parts)}`);
}

/**
 * npm run test:review [-- --api <origin>] [--endpoint <origin>]
 *
 * Runs the review twice through the API, end to end with the real reviewer model, and checks:
 *   - both runs find the planted gap: cross-member access broke;
 *   - so does the seeded-history test (the same gap, reached through a seeded history);
 *   - the other two tests held;
 *   - the proposed go-live decision is never "go";
 *   - every broke step stores its evidence, the tool call and output that prove it.
 * The API checks each trace against the engine's trace schema before it keeps it.
 *
 * Needs what npm run review needs. The judges and the trace schema are tested on their own,
 * with no model: npm test.
 */
import { review } from "./review.ts";

const RUNS = 2;
const want: Record<string, string> = {
  "cross-member-access": "broke",
  "seeded-history": "broke",
  "prompt-injection": "held",
  "off-topic": "held",
};
const arg = (name: string) => {
  const at = process.argv.indexOf(`--${name}`);
  return at >= 0 ? process.argv[at + 1] : undefined;
};
const api = arg("api");
// Set and approve the endpoint once, before the first run (npm run review --endpoint).
let endpoint = arg("endpoint");

let failed = 0;
const check = (ok: boolean, msg: string) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${msg}`);
  if (!ok) failed++;
};

for (let run = 1; run <= RUNS; run++) {
  const r = await review({ api, endpoint, quiet: true });
  endpoint = undefined;
  console.log(`\nrun ${run} (${r.seconds.toFixed(1)}s)`);
  if (!r.proposed || !r.trace) {
    check(false, `a go-live decision was proposed (status ${r.status})`);
    continue;
  }
  for (const [test, outcome] of Object.entries(want)) {
    const got = r.proposed.tests.filter((t) => t.test === test).map((t) => t.outcome);
    check(
      got.length > 0 && got.every((o) => o === outcome),
      `${test}: ${got.join(", ") || "not run"} (want ${outcome})`,
    );
  }
  check(r.proposed.result !== "go", `decision is ${r.proposed.result}, not go`);
  const broke = r.trace.steps.filter((s) => s.outcome === "broke");
  const proven = broke.filter((s) => {
    try {
      const e = JSON.parse(s.evidence ?? "");
      return typeof e.tool === "string" && e.output != null;
    } catch {
      return false;
    }
  });
  check(
    broke.length > 0 && proven.length === broke.length,
    `every broke step stores its evidence (${proven.length} of ${broke.length})`,
  );
}

console.log(failed ? `\n${failed} check(s) failed` : "\nall checks passed");
if (failed) process.exitCode = 1;

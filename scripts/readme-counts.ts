/**
 * node scripts/readme-counts.ts [--write]
 *
 * Keeps the test counts in README.md true. `npm test` writes its results to
 * test-results/, then runs this with no flag: it fails if any count in the README is out of date.
 * After tests change, run `npm test` and then this with --write. No dependencies: Node 22.18+.
 */
import { readFileSync, writeFileSync } from "node:fs";

interface Result {
  numTotalTests: number;
  numFailedTests: number;
  testResults: { name: string; assertionResults: unknown[] }[];
}

let results: Result;
try {
  results = JSON.parse(readFileSync("test-results/results.json", "utf8")) as Result;
} catch {
  console.error("No test-results/results.json. Run npm test first.");
  process.exit(1);
}
if (results.numFailedTests > 0) {
  console.error("Some tests fail. Fix them before counting.");
  process.exit(1);
}

/** How many tests are in the files whose path contains this. */
const count = (path: string) =>
  results.testResults
    .filter((file) => file.name.includes(path))
    .reduce((sum, file) => sum + file.assertionResults.length, 0);

const counts: Record<string, number> = {
  total: results.numTotalTests,
  engine:
    count("/packages/engine/") +
    count("/packages/schemas/") +
    count("/packages/checks/") +
    count("/evals/") +
    count("/packages/architecture/") +
    count("/packages/assurance/") +
    count("/packages/portfolio/") +
    count("/apps/worker/"),
  api: count("/apps/api/"),
  web: count("/apps/web/") + count("/packages/ui/") + count("/packages/diagrams/"),
  safety: count("/safety.test.ts"),
};

const before = readFileSync("README.md", "utf8");
const after = before
  .replace(
    /(<!-- count:(\w+) -->)\d+(<!-- \/count -->)/g,
    (whole, open: string, key: string, close: string) =>
      key in counts ? `${open}${counts[key]}${close}` : whole,
  )
  .replace(/badge\/tests-\d+/g, `badge/tests-${counts.total}`);

if (after === before) {
  console.log(`README counts are up to date (${counts.total} tests).`);
} else if (process.argv.includes("--write")) {
  writeFileSync("README.md", after);
  console.log(`README counts updated (${counts.total} tests).`);
} else {
  console.error("README counts are out of date. Run: node scripts/readme-counts.ts --write");
  process.exit(1);
}

/**
 * node scripts/readme-counts.ts [--write]
 *
 * Keeps the test counts in README.md true. `npm test` writes each package's vitest results to
 * test-results/, then runs this with no flag: it fails if any count in the README is out of date.
 * After tests change, run `npm test` and then this with --write. No dependencies: Node 22.18+.
 */
import { readFileSync, writeFileSync } from "node:fs";

const packages = { review: "packages/review", api: "apps/api", web: "apps/web" } as const;
type Name = keyof typeof packages;

interface Result {
  numTotalTests: number;
  numFailedTests: number;
  testResults: { name: string; assertionResults: unknown[] }[];
}

const results = {} as Record<Name, Result>;
for (const name of Object.keys(packages) as Name[]) {
  try {
    results[name] = JSON.parse(readFileSync(`test-results/${name}.json`, "utf8")) as Result;
  } catch {
    console.error(`No test-results/${name}.json. Run npm test first.`);
    process.exit(1);
  }
  if (results[name].numFailedTests > 0) {
    console.error(`${packages[name]} has failing tests. Fix them before counting.`);
    process.exit(1);
  }
}

const safety = results.review.testResults.find((f) => f.name.endsWith("/safety.test.ts"));
const counts: Record<string, number> = {
  total: Object.values(results).reduce((sum, r) => sum + r.numTotalTests, 0),
  review: results.review.numTotalTests,
  api: results.api.numTotalTests,
  web: results.web.numTotalTests,
  safety: safety?.assertionResults.length ?? 0,
};

const before = readFileSync("README.md", "utf8");
const after = before
  .replace(/(<!-- count:(\w+) -->)\d+(<!-- \/count -->)/g, (whole, open: string, key: string, close: string) =>
    key in counts ? `${open}${counts[key]}${close}` : whole,
  )
  .replace(/badge\/tests-\d+%20passing/g, `badge/tests-${counts.total}%20passing`);

if (after === before) {
  console.log(`README counts are up to date (${counts.total} tests).`);
} else if (process.argv.includes("--write")) {
  writeFileSync("README.md", after);
  console.log(`README counts updated (${counts.total} tests).`);
} else {
  console.error("README counts are out of date. Run: node scripts/readme-counts.ts --write");
  process.exit(1);
}

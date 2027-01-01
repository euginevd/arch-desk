/**
 * npm run gate:security -- --folder <an app's checkout> [--name <its name>] [--report <file>] [--fresh]
 *
 * Software Factory's security gate for an app that lives in its own repository. It only reads, calls no
 * model and costs nothing. It writes a report anyone can read, and ends with an error when the app
 * doesn't pass. action.yml runs the same thing in the app's own pipeline.
 */
import { execFileSync } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";
import { basename, resolve } from "node:path";
import { parseArgs } from "node:util";
import { gateReport, scan } from "../packages/factory/src/index.ts";

const { values } = parseArgs({
  options: {
    folder: { type: "string", default: "." },
    report: { type: "string" },
    name: { type: "string" },
    /** Fetch the scanner's newest list of known problems first. */
    fresh: { type: "boolean", default: false },
  },
});
const folder = resolve(values.folder);
if (!existsSync(folder)) throw new Error(`There's no folder at ${folder}.`);
let commit: string | null = null;
try {
  commit = execFileSync("git", ["rev-parse", "HEAD"], { cwd: folder, encoding: "utf8" }).trim();
} catch {
  // A folder that isn't a repository still gets its report, with no commit on it.
}
const gates = await scan(folder, false, { fresh: values.fresh });
const text = gateReport({ name: values.name ?? basename(folder), commit, on: new Date(), gates });
if (values.report) writeFileSync(values.report, text);
console.log(text);
process.exitCode = gates.every(({ passed }) => passed) ? 0 : 1;

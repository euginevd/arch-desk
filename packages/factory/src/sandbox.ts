import { realpath } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { program } from "./program.ts";

// Runs an app's tests. The code was written by a model, so it gets a process that can read its own
// folder and nothing more: no writing, no other programs, no network, none of our environment, and
// no code made from text.

const HERE = fileURLToPath(new URL("../sandbox/", import.meta.url));

export interface TestResult {
  name: string;
  ok: boolean;
  /** What went wrong, in the runner's words. */
  problem: string | null;
}
export interface TestRun {
  ok: boolean;
  tests: TestResult[];
  /** Why there are no results, when there aren't. */
  problem: string | null;
}

/** Reads the runner's own report. Each test is one line, with what went wrong under it. */
export function readTap(text: string): TestResult[] {
  const found: TestResult[] = [];
  const lines = text.split(/\r?\n/);
  for (const [i, line] of lines.entries()) {
    const [, bad, name] = /^\s*(not )?ok \d+ - (.*)$/.exec(line) ?? [];
    if (name === undefined) continue;
    const after = lines.slice(i + 1, i + 60);
    const end = after.findIndex((each) => /^\s*\.\.\.$/.test(each));
    const at = after.slice(0, Math.max(end, 0)).findIndex((each) => /^\s*error:/.test(each));
    const why = at < 0 ? [] : after.slice(at, Math.min(end, at + 12));
    found.push({
      name: name.replace(/\\(.)/g, "$1").replace(/ # (?:SKIP|TODO).*$/i, ""),
      // A test that was skipped proves nothing.
      ok: !bad && !/ # (?:SKIP|TODO)\b/i.test(name),
      problem: bad
        ? why
            .map((each) => each.trim())
            .join("\n")
            .slice(0, 1500) || "It failed."
        : null,
    });
  }
  return found;
}

export async function runTests(
  folder: string,
  files: readonly string[],
  signal?: AbortSignal,
): Promise<TestRun> {
  if (!files.length) return { ok: false, tests: [], problem: "There are no tests." };
  const root = await realpath(folder);
  const ran = await program(
    process.execPath,
    [
      "--permission",
      `--allow-fs-read=${join(root, "src")}`,
      `--allow-fs-read=${join(root, "test")}`,
      `--allow-fs-read=${join(root, "lib")}`,
      `--allow-fs-read=${join(root, "package.json")}`,
      `--allow-fs-read=${HERE}`,
      "--disallow-code-generation-from-strings",
      "--max-old-space-size=256",
      "--no-warnings",
      "--test-reporter=tap",
      `--import=${pathToFileURL(join(HERE, "guard.mjs")).href}`,
      join(HERE, "run.mjs"),
      ...files.map((name) => pathToFileURL(join(root, name)).href),
    ],
    { cwd: root, seconds: 60, bare: true, signal },
  );
  const tests = readTap(ran.out);
  if (ran.late) return { ok: false, tests, problem: "The tests ran for longer than a minute." };
  if (ran.code !== 0 && tests.every((each) => each.ok)) {
    const said = (ran.err || ran.out).trim().slice(0, 1500);
    return { ok: false, tests, problem: said || "The tests stopped before the end." };
  }
  return {
    ok: tests.length > 0 && tests.every((each) => each.ok),
    tests,
    problem: tests.length ? null : "No test ran.",
  };
}

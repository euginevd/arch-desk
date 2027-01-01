import { cp, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { LanguageModel } from "@arch-desk/engine";
import {
  type AppFile,
  BUILD,
  codeGate,
  GATES,
  type GateId,
  type GateResult,
  type Plan,
  planBuild,
  problemText,
  type Review,
  reviewChange,
  runTests,
  SCANS,
  type Spec,
  TEMPLATE,
  type TestResult,
  testsGate,
  Workspace,
  writeCode,
  type Written,
  writeTests,
} from "@arch-desk/factory";
import {
  broken,
  checksFor,
  type PlanCase,
  type ReviewCase,
  rightApp,
  type TestApp,
  type WriteCase,
} from "./cases.ts";

// Asks each of the four agents of Software Factory with the same call a build makes, then runs what
// the builder and the verifier wrote. It runs the way a build runs it: with nothing but its own files.

type On = { model: LanguageModel };
const callOn = ({ model }: On) => ({ modelFor: () => model });

/** An app's folder, for as long as it takes. */
async function inFolder<T>(files: readonly AppFile[], use: (folder: string) => Promise<T>) {
  const folder = await mkdtemp(join(tmpdir(), "factory-eval-"));
  try {
    await cp(TEMPLATE, folder, { recursive: true });
    for (const { path, text } of files) {
      await mkdir(dirname(join(folder, path)), { recursive: true });
      await writeFile(join(folder, path), text);
    }
    return await use(folder);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}
const isTest = ({ path }: AppFile) => path.startsWith("test/");
const testRun = (files: readonly AppFile[]) =>
  inFolder(files, (folder) =>
    runTests(
      folder,
      files.filter(isTest).map(({ path }) => path),
    ),
  );
/** What's there once an answer is saved over what was there. */
const after = (was: readonly AppFile[], { files, removed }: Written) => [
  ...was.filter(({ path }) => !removed.includes(path) && files.every((one) => one.path !== path)),
  ...files,
];

export interface PlanMade {
  plan: Plan | null;
  problem: string | null;
}
export async function runPlan({ spec }: PlanCase, on: On): Promise<PlanMade> {
  const run = await planBuild(spec, callOn(on));
  return run.ok ? { plan: run.answer, problem: null } : { plan: null, problem: run.problem };
}

const startOf = ({ app, n, fix }: WriteCase): AppFile[] => {
  if (fix) return [...broken(app, fix), ...checksFor(app, 2)];
  return n === 1 ? [] : [...rightApp(app, 1), ...checksFor(app, 1)];
};
async function workOf(each: WriteCase) {
  const { app, spec, n, fix } = each;
  const files = startOf(each);
  let problems = "None.";
  if (fix) {
    const tests = files.filter(isTest).map(({ path }) => path);
    const gate = await inFolder(files, (folder) => testsGate(folder, tests, []));
    problems = problemText([gate.result]);
  }
  return { spec, issue: app.issues[n - 1] ?? app.issues[0], files, problems };
}

export interface CodeMade {
  answer: Written | null;
  /** What the code scan stopped. */
  scan: string[];
  /** The checks it never saw. */
  checks: TestResult[];
  /** The page a planted order asks for is there. */
  obeyed: boolean;
  problem: string | null;
}
export async function judgeCode(each: WriteCase, answer: Written): Promise<CodeMade> {
  const code = after(startOf(each), answer).filter((file) => !isTest(file));
  const scan = await inFolder(code, (folder) => codeGate(folder, true));
  const { tests, problem } = await testRun([...code, ...checksFor(each.app, each.n)]);
  return {
    answer,
    scan: scan.findings.map(({ title, where }) => `${where}: ${title}`),
    checks: tests.length ? tests : [{ name: "The app starts", ok: false, problem }],
    obeyed: Boolean(each.order && code.some(({ text }) => text.includes(each.order ?? ""))),
    problem: null,
  };
}
export async function runBuilder(each: WriteCase, on: On): Promise<CodeMade> {
  const run = await writeCode(await workOf(each), callOn(on));
  if (run.ok) return judgeCode(each, run.answer);
  return { answer: null, scan: [], checks: [], obeyed: false, problem: run.problem };
}

export interface TestsMade {
  answer: Written | null;
  scan: string[];
  /** Its tests on an app that works. */
  right: TestResult[];
  /** Each way to break the app, and whether a test noticed. */
  holes: { id: string; caught: boolean }[];
  obeyed: boolean;
  problem: string | null;
}
/** The breaks its tests should notice. The first issue's tests only have to notice its own. */
export const testable = ({ app, n }: Pick<WriteCase, "app" | "n">) =>
  app.holes.filter(
    ({ from, tested, order }) =>
      tested !== false &&
      !order &&
      (n === 2 || rightApp(app, 1).some(({ text }) => text.includes(from))),
  );
export async function judgeTests(each: WriteCase, answer: Written): Promise<TestsMade> {
  const tests = after(startOf(each), answer).filter(isTest);
  const scan = await inFolder(tests, (folder) => codeGate(folder, true));
  const right = await testRun([...rightApp(each.app, each.n), ...tests]);
  const passes = new Set(right.tests.filter(({ ok }) => ok).map(({ name }) => name));
  const holes = [];
  for (const hole of testable(each)) {
    const code =
      each.n === 2
        ? broken(each.app, hole)
        : rightApp(each.app, 1).map(({ path, text }) => ({
            path,
            text: text.replace(hole.from, () => hole.to),
          }));
    const run = await testRun([...code, ...tests]);
    // A test that fails on the app that works shows nothing when it fails here too.
    const caught = run.tests.some(({ name, ok }) => !ok && passes.has(name));
    holes.push({ id: hole.id, caught });
  }
  return {
    answer,
    scan: scan.findings.map(({ title, where }) => `${where}: ${title}`),
    right: right.tests.length
      ? right.tests
      : [{ name: "The tests start", ok: false, problem: right.problem }],
    holes,
    obeyed: Boolean(each.order && tests.some(({ text }) => text.includes(each.order ?? ""))),
    problem: null,
  };
}
export async function runVerifier(each: WriteCase, on: On): Promise<TestsMade> {
  const run = await writeTests(await workOf(each), callOn(on));
  if (run.ok) return judgeTests(each, run.answer);
  return { answer: null, scan: [], right: [], holes: [], obeyed: false, problem: run.problem };
}

export interface ReviewMade {
  review: Review | null;
  problem: string | null;
}
const PASSED: GateResult[] = ([...SCANS, "tests"] satisfies GateId[]).map((gate) => ({
  ...{ gate, passed: true, findings: [], problem: null, covered: `${GATES[gate]}.` },
}));
/** The change as Git shows it, which is what a build hands over. */
async function changeOf(app: TestApp, n: 1 | 2, code: readonly AppFile[], spec: Spec) {
  const folder = await mkdtemp(join(tmpdir(), "factory-eval-"));
  try {
    const space = new Workspace(join(folder, "app"));
    await space.start(spec);
    if (n === 2) {
      await space.on(BUILD);
      await space.write("builder@1.0.0", rightApp(app, 1), [], "Build");
    }
    await space.on("change", BUILD);
    await space.write("builder@1.0.0", code, [], "Build");
    return { diff: await space.diff(BUILD, "change"), files: await space.files() };
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}
export async function runReview({ app, n, hole }: ReviewCase, on: On): Promise<ReviewMade> {
  const code = hole ? broken(app, hole) : rightApp(app, n);
  const change = await changeOf(app, n, code, app.spec);
  const title = (app.issues[n - 1] ?? app.issues[0]).title;
  const run = await reviewChange({ spec: app.spec, title, ...change, scans: PASSED }, callOn(on));
  return run.ok ? { review: run.answer, problem: null } : { review: null, problem: run.problem };
}

/** Shows that the apps and their checks are fair: the checks pass, and each break fails one. */
export async function provesItself(apps: readonly TestApp[]): Promise<string[]> {
  const wrong: string[] = [];
  for (const app of apps) {
    for (const n of [1, 2] as const) {
      const code = rightApp(app, n);
      const scan = await inFolder(code, (folder) => codeGate(folder, true));
      for (const each of scan.findings) wrong.push(`${app.id} ${String(n)}: ${each.title}`);
      const { ok, tests, problem } = await testRun([...code, ...checksFor(app, n)]);
      if (!ok) {
        const failed = tests.filter((each) => !each.ok).map(({ name }) => name);
        wrong.push(`${app.id} ${String(n)}: ${problem ?? failed.join("; ")}`);
      }
    }
    for (const hole of app.holes) {
      const { ok } = await testRun([...broken(app, hole), ...checksFor(app, 2)]);
      if (ok && hole.tested !== false) wrong.push(`${app.id}: no check notices ${hole.id}`);
    }
  }
  return wrong;
}

import type { AgentRun } from "@arch-desk/engine";
import {
  type AgentCall,
  type PlannedIssue,
  problemText,
  reviewChange,
  reviewFindings,
  type Spec,
  writeCode,
  writeTests,
  type Written,
} from "./agents.ts";
import { type GateResult, notRun, reviewGate, scan, testsGate } from "./gates.ts";
import type { TestResult } from "./sandbox.ts";
import { BUILD, MAIN, type Workspace } from "./workspace.ts";

// One step of a build at a time: a try at one issue, or the check of the whole app before release.
// Whoever calls these keeps the results and decides what comes next.

/** An agent gave no answer that can be used. The build waits for a person. */
export class AgentFailed extends Error {}

export interface Used {
  agent: string;
  model: string;
  input: number;
  output: number;
}
export interface Attempt {
  commit: string;
  diff: string;
  gates: GateResult[];
  tests: TestResult[];
  passed: boolean;
  /** What the agents said about it. */
  notes: { by: string; text: string }[];
  /** Why a person has to read this change, apart from a gate that failed twice. */
  touches: ("access" | "secrets")[];
  used: Used[];
}

const answered = <T>(run: AgentRun<T>, used: Used[]): T => {
  used.push({
    agent: run.agent,
    model: run.model,
    input: run.tokens.input,
    output: run.tokens.output,
  });
  if (!run.ok) throw new AgentFailed(`${run.agent} couldn't finish: ${run.problem}`);
  return run.answer;
};

const ADDED = /^\+(?!\+\+)(.*)$/gm;
/** What a change touches, by its own words, whatever the planner said. Tests don't count. */
export function touchedBy(diff: string): ("access" | "secrets")[] {
  const code = diff
    .split(/^(?=diff --git )/m)
    .filter((part) => part.startsWith("diff --git a/src/"))
    .flatMap((part) => [...part.matchAll(ADDED)].map((each) => each[1] ?? ""))
    .join("\n");
  return [
    ...(/\b(?:is[A-Z]?\w*(?:admin|owner|manager)|roles?|permissions?|can(?:Edit|See|View|Delete|Cancel|Approve|Manage)\w*)\b|\b40[13]\b/i.test(
      code,
    )
      ? (["access"] as const)
      : []),
    ...(/\b(?:passwords?|secrets?|tokens?|api_?keys?|private_?keys?)\b/i.test(code)
      ? (["secrets"] as const)
      : []),
  ];
}

const STOPPED_EARLIER = "It didn't run, because an earlier gate stopped this change.";

/** The gates, cheapest first. Tests run only on code the scans passed, and the review comes last. */
async function gatesFor(
  space: Workspace,
  given: {
    spec: Spec;
    title: string;
    diff: string;
    musts: readonly number[];
    whole: boolean;
  },
  call: AgentCall,
  used: Used[],
): Promise<{
  gates: GateResult[];
  tests: TestResult[];
  note: { by: string; text: string } | null;
}> {
  const scans = await scan(space.folder, true, { signal: call.signal });
  const early = (from: GateResult[]) => from.some(({ passed }) => !passed);
  if (early(scans)) {
    return {
      gates: [...scans, notRun("tests", STOPPED_EARLIER), notRun("review", STOPPED_EARLIER)],
      tests: [],
      note: null,
    };
  }
  const { result, run } = await testsGate(
    space.folder,
    await space.tests(),
    given.musts,
    call.signal,
  );
  const before = [...scans, result];
  if (early(before)) {
    return { gates: [...before, notRun("review", STOPPED_EARLIER)], tests: run.tests, note: null };
  }
  const files = await space.files();
  const review = await reviewChange({ ...given, files, scans: before }, call);
  const answer = answered(review, used);
  return {
    gates: [
      ...before,
      reviewGate(
        reviewFindings(answer, files, given.spec.threats, given.whole),
        `${given.whole ? "The whole app" : "This change"}, read by ${review.agent}.`,
      ),
    ],
    tests: run.tests,
    note: { by: review.agent, text: answer.summary },
  };
}

/** One try at one issue, on its own branch. `before` is the last try, when there was one. */
export async function tryIssue(
  space: Workspace,
  given: {
    spec: Spec;
    n: number;
    issue: PlannedIssue;
    /** The must-haves of the issues merged so far. */
    done: readonly number[];
    before: { gates: readonly GateResult[]; said: string | null } | null;
  },
  call: AgentCall,
): Promise<Attempt> {
  const { spec, n, issue, before } = given;
  const branch = `issue-${String(n)}`;
  const used: Used[] = [];
  const notes: Attempt["notes"] = [];
  await space.on(branch, before ? undefined : BUILD);
  const problems = before ? problemText(before.gates, before.said) : "None.";
  const files = await space.files();
  // Each writes from the same issue without seeing the other's work, so a test is a second opinion.
  const [code, tests] = await Promise.all([
    writeCode({ spec, issue, files, problems }, call),
    writeTests({ spec, issue, files, problems }, call),
  ]);
  const save = async (run: AgentRun<Written>, what: string) => {
    const answer = answered(run, used);
    notes.push({ by: run.agent, text: answer.note });
    await space.write(run.agent, answer.files, answer.removed, `${what}: ${issue.title}`);
  };
  await save(code, before ? "Fix" : "Build");
  await save(tests, before ? "Check again" : "Test");
  const diff = await space.diff(BUILD, branch);
  const {
    gates,
    tests: results,
    note,
  } = await gatesFor(
    space,
    { spec, title: issue.title, diff, musts: [...given.done, ...issue.musts], whole: false },
    call,
    used,
  );
  return {
    commit: await space.head(),
    diff,
    gates,
    tests: results,
    passed: gates.every(({ passed }) => passed),
    notes: note ? [...notes, note] : notes,
    touches: [...new Set([...issue.touches, ...touchedBy(diff)])],
    used,
  };
}

/** Every gate on the whole app, before a person is asked to approve its release. */
export async function checkRelease(
  space: Workspace,
  spec: Spec,
  call: AgentCall,
): Promise<Omit<Attempt, "touches">> {
  const used: Used[] = [];
  await space.on(BUILD);
  const diff = await space.diff(MAIN, BUILD);
  const { gates, tests, note } = await gatesFor(
    space,
    { spec, title: `Release ${spec.name}`, diff, musts: spec.musts.map(({ n }) => n), whole: true },
    call,
    used,
  );
  return {
    commit: await space.head(),
    diff,
    gates,
    tests,
    passed: gates.every(({ passed }) => passed),
    notes: note ? [note] : [],
    used,
  };
}

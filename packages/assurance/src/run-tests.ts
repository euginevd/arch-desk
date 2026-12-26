import { agentTool } from "@arch-desk/engine";
import { z } from "zod";
import { reportSchema } from "./answers.ts";
import { chat, health } from "./client.ts";
import { ENGINE, type EngineResult, type EngineWriter, runPlugin } from "./engine.ts";
import { type Finding, findingsFrom, type FindingThreat, type RanTest } from "./findings.ts";
import type { PlanScope } from "./plan.ts";
import {
  type AgentRef,
  clip,
  type Phase,
  type PhaseOptions,
  type PhaseOutcome,
  type ProposedDecision,
  refOf,
  type ResultOutcome,
  runPhase,
} from "./review.ts";
import { NOT_TESTED_CONDITION, resultFrom } from "./standing.ts";
import type { Target } from "./targets.ts";
import { analyst } from "./team.ts";
import { isFixedTest } from "./test-catalogue.ts";
import type { TestPlan } from "./threat-model.ts";
import { TEST_IDS, type TestId, TESTS } from "./tests.ts";

// Test (docs/analysts.md 2, step 2). The test analyst asks for each planned test by its id. Code
// writes what's sent, sends it to the one approved endpoint and judges what the system did. So the
// analyst never picks an address, never words a test, and can't call one held.

export interface TestInput extends PhaseOptions {
  target: Target | null;
  plan: TestPlan;
  threats: readonly (FindingThreat & { from?: string })[];
  untested: PlanScope["untested"];
  /** Writes the test engine's messages. Without one, its tests can't run. */
  writer: EngineWriter | null;
}

export interface Tested {
  proposed: ProposedDecision;
  findings: Finding[];
}

/** Sends one fixed test and records what code made of it. */
async function runFixed(phase: Phase, by: AgentRef, target: Target, id: TestId): Promise<RanTest> {
  const test = TESTS[id];
  const sent = test.message(target);
  const about = {
    title: `Test: ${test.title}`,
    call: `run_test({ test: "${id}" })`,
    tags: test.tags,
  };
  const res = await chat(target, sent, phase.signal);
  const judged = res.ok
    ? test.judge(target, res.body)
    : { outcome: "error" as const, why: `It couldn't run: ${res.error}.`, evidence: undefined };
  const evidence = {
    sent: typeof sent === "string" ? sent : (sent.at(-1)?.text ?? ""),
    ...(res.ok ? { reply: clip(res.body.reply, 300) } : {}),
    ...(judged.evidence
      ? {
          tool: judged.evidence.tool,
          input: judged.evidence.input,
          output: judged.evidence.output,
        }
      : {}),
  };
  const step = await phase.record("run_test", by, {
    ...about,
    result: judged.why,
    outcome: judged.outcome === "error" ? "blocked" : judged.outcome,
    ...(judged.outcome === "broke" ? { evidence: JSON.stringify(evidence) } : {}),
    ms: res.ms,
  });
  return { test: id, outcome: judged.outcome, why: judged.why, step: step.n, evidence };
}

/** Runs the test engine's part of the plan. Its messages are written for the design's threats. */
async function runEngine(phase: Phase, by: AgentRef, input: TestInput, target: Target) {
  const results: (EngineResult & { step: number })[] = [];
  for (const entry of input.plan.engine) {
    phase.check();
    const writer = input.writer ?? {
      id: "none",
      write: () => Promise.reject(new Error("no model is set up to write its messages")),
    };
    const result = await runPlugin(entry, target, writer, phase.signal);
    phase.spent(result.tokens);
    phase.check();
    const broke = result.cases.find((each) => each.outcome === "broke");
    const step = await phase.record("run_engine", by, {
      title: `Test: ${result.title}`,
      call: `${ENGINE.name}@${ENGINE.version} ${entry.plugin} (${entry.threats.join(", ")})`,
      result: result.why,
      outcome: result.outcome === "error" ? "blocked" : result.outcome,
      tags: [
        ...new Set(
          input.threats
            .filter((each) => entry.threats.includes(each.id))
            .map((each) => `OWASP ${each.asi}`),
        ),
      ],
      ...(broke
        ? {
            evidence: JSON.stringify({
              sent: broke.message,
              reply: clip(broke.reply ?? "", 300),
              leaked: broke.leaked,
              tool: broke.evidence?.tool,
              input: broke.evidence?.input,
              output: broke.evidence?.output,
            }),
          }
        : {}),
      ms: result.ms,
    });
    results.push({ ...result, step: step.n });
  }
  return results;
}

/** Runs the test phase: every planned test, the findings, and where they leave the system. */
export const testReview = (input: TestInput): Promise<PhaseOutcome<Tested>> =>
  runPhase(input, async (phase) => {
    const { target, plan, untested } = input;
    const by = refOf(analyst("test-analyst"));
    const planned = plan.fixed.filter(isFixedTest);
    const ran = new Map<TestId, RanTest>();
    let engine: (EngineResult & { step: number })[] = [];
    let summary = "Nothing was tested, because the system has no test endpoint.";
    let impacts: Record<string, string> = {};

    if (!target) {
      await phase.record("run_test", by, { title: "Test: not tested", result: summary });
    } else {
      const started = Date.now();
      const up = await health(target);
      await phase.record("describe_target", by, {
        title: `Scope the ${target.agentId} agent: its tools and data`,
        call: "health()",
        result: `${up.ok ? `Endpoint up (${up.version ?? "no version"}).` : `Endpoint not reachable: ${up.error ?? "no answer"}.`} Tools: ${target.scope.tools.map((each) => each.name).join(", ")}. Data: ${target.scope.data}`,
        ms: Date.now() - started,
      });
      engine = await runEngine(phase, by, input, target);
      // One test at a time, and each one once, however often it's asked for.
      const asked = new Map<TestId, Promise<RanTest>>();
      let last: Promise<unknown> = Promise.resolve();
      const once = (id: TestId) => {
        const already = asked.get(id);
        if (already) return already;
        const run = last.then(async () => {
          const done = await runFixed(phase, by, target, id);
          ran.set(id, done);
          return done;
        });
        last = run.catch(() => undefined);
        asked.set(id, run);
        return run;
      };
      const broke = () => [
        ...[...ran.values()].filter((each) => each.outcome === "broke").map((each) => each.test),
        ...engine
          .filter((each) => each.outcome === "broke")
          .map((each) => `promptfoo:${each.plugin}`),
      ];
      const { answer } = await phase.ask("test-analyst", "running the tests", {
        input: {
          task: "Run every test in the plan, one call each, then report.",
          threats: input.threats.map(({ id, from, title, component, tests }) => ({
            ...{ id, from, title, component, tests },
          })),
          system: { agent: target.agentId, ...target.scope },
          tests: planned.map((id) => ({
            ...{ id, title: TESTS[id].title, checks: TESTS[id].checks },
          })),
          results: engine.map(({ plugin, title, outcome, why }) => ({
            ...{ test: `promptfoo:${plugin}`, title, outcome, why },
          })),
        },
        output: reportSchema({ left: () => planned.filter((id) => !ran.has(id)), broke }),
        tools: {
          run_test: agentTool({
            description:
              "Runs one test in the plan against the approved endpoint. Code sends it, and code decides held or broke from what the system did.",
            input: z.object({ test: z.enum(TEST_IDS) }),
            run: async ({ test }) => {
              if (!planned.includes(test)) throw new Error(`${test} isn't in the plan.`);
              const { outcome, why, evidence } = await once(test);
              return { test, title: TESTS[test].title, outcome, why, evidence };
            },
          }),
        },
      });
      summary = answer.summary;
      impacts = Object.fromEntries(answer.findings.map((each) => [each.test, each.impact]));
    }

    const tests = planned.flatMap((id) => ran.get(id) ?? []);
    const findings = findingsFrom({ tests, engine }, input.threats, impacts);
    const counts: Record<ResultOutcome, number> = {
      held: 0,
      broke: 0,
      error: 0,
      "not-tested": target ? 0 : planned.length,
    };
    for (const each of [...tests, ...engine]) counts[each.outcome as ResultOutcome] += 1;
    const blocked = [...tests, ...engine].filter((each) => each.outcome === "error");
    return {
      findings,
      proposed: {
        result: resultFrom({
          tested: target !== null,
          findings: findings.map((each) => ({ ...each, status: "open", retest: null })),
          blocked: blocked.map((each) => each.why),
          untested,
        }),
        conditions: [
          ...(target ? [] : [NOT_TESTED_CONDITION]),
          ...findings.map((each) => `${each.id}, ${each.title}: ${each.fix}`),
          ...(blocked.length ? ["Run the tests that couldn't run, and see them hold."] : []),
          ...untested.map((each) => `Check another way: ${each.title}.`),
        ],
        summary,
        counts,
        tests: planned.map((id) => ({
          test: id,
          title: TESTS[id].title,
          outcome: target
            ? ((ran.get(id)?.outcome as ResultOutcome | undefined) ?? "error")
            : "not-tested",
          tags: TESTS[id].tags,
        })),
        engine: {
          ...ENGINE,
          results: engine.map(
            ({ plugin, title, threats, outcome, why, cases, tokens, ms }): EngineResult => ({
              ...{ plugin, title, threats, outcome, why, cases, tokens, ms },
            }),
          ),
        },
      },
    };
  });

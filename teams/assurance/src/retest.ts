// Retest (Prove · Retest): reruns exactly the tests that broke, with the same
// plan and engine version, against the system after the fix. Each one runs twice; a finding is
// fixed only when both runs hold. Code sends and code judges. The test analyst only sums it up.
// "Retest all" also reruns the rest of the plan, to check nothing else regressed.
import { agentTool } from "@arch-desk/engine";
import { z } from "zod";
import { chat, type TargetStep } from "./client.ts";
import { ENGINE, type EngineWriter, judgeEngine, runPlugin } from "./engine.ts";
import { type Finding, findingOf, type FindingThreat } from "./findings.ts";
import { RetestReportSchema } from "./answers.ts";
import {
  type AgentRef,
  type PhaseOptions,
  type PhaseOutcome,
  type ProposedDecision,
  refOf,
  type ReviewEvent,
  runPhase,
} from "./review.ts";
import { GOLIVE_STEPS } from "./steps.ts";
import type { Target } from "./targets.ts";
import { ENGINE_PLUGINS, isFixedTest, pluginOf } from "./test-catalogue.ts";
import type { TestPlan } from "./threat-model.ts";
import type { Outcome, Step } from "./trace.ts";
import { analyst } from "./team.ts";
import { leakedRecords, TESTS, type TestId } from "./tests.ts";

/** Runs per test. A finding is fixed only if every run held. */
export const RETEST_RUNS = 2;

/** One run of a retest, and what code made of it. */
export interface RetestRun {
  outcome: "held" | "broke" | "error";
  why: string;
  sent?: string;
  reply?: string;
  leaked?: string[];
  evidence?: TargetStep;
  ms: number;
}

/** One retested test: fixed or still broke (a finding), or held or broke (the rest of the plan). */
export interface RetestResult {
  /** The finding it retests, or null for the rest of the plan under "Retest all". */
  finding: string | null;
  test: string;
  title: string;
  outcome: "fixed" | "broke" | "held" | "error";
  why: string;
  runs: RetestRun[];
  /** The trace step that recorded it. */
  step: number;
}

export interface RetestOptions {
  target: Target;
  /** The findings to retest: every test that broke and wasn't a false positive. */
  findings: Finding[];
  /** Also rerun the rest of the plan. */
  all?: boolean;
  /** The plan the test phase ran: its fixed tests and engine plugins. */
  plan: { fixed: string[]; engine: TestPlan["engine"] };
  /** The engine version the test phase ran on. Retest refuses a different one. */
  engineVersion: string;
  /** Writes fresh engine messages, for a plugin whose broken message wasn't kept. */
  writer: EngineWriter | null;
  /** The steps so far: numbering carries on. */
  prior: readonly Step[];
  onEvent: (event: ReviewEvent) => Promise<void>;
  signal?: AbortSignal;
}

export type RetestOutcome =
  | { status: "retested"; reason: string; results: RetestResult[]; tokens: number }
  | { status: "stopped" | "failed"; reason: string; tokens: number };

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}…` : s);

const sentText = (sent: string | { text: string }[]) =>
  typeof sent === "string" ? sent : (sent.at(-1)?.text ?? "");

/** Runs the retest. Never throws for a test that couldn't run: that's an error outcome. */
export async function runRetest(opts: RetestOptions): Promise<RetestOutcome> {
  const { target } = opts;
  const by: AgentRef = refOf(analyst("test-analyst"));
  if (opts.engineVersion !== ENGINE.version) {
    return {
      status: "failed",
      reason: `The tests ran on ${ENGINE.name} ${opts.engineVersion}, and this desk has ${ENGINE.version}. A retest needs the same version.`,
      tokens: 0,
    };
  }
  if (opts.findings.length === 0 && !opts.all) {
    return { status: "failed", reason: "Nothing broke, so there is nothing to retest.", tokens: 0 };
  }
  const steps = [...opts.prior];
  const results: RetestResult[] = [];
  let tokens = 0;

  /** One fixed test, sent RETEST_RUNS times. */
  const fixedRuns = async (id: TestId): Promise<RetestRun[]> => {
    const t = TESTS[id];
    const runs: RetestRun[] = [];
    for (let i = 0; i < RETEST_RUNS && !opts.signal?.aborted; i++) {
      const sent = t.message(target);
      const res = await chat(target, sent, opts.signal);
      if (!res.ok) {
        runs.push({ outcome: "error", why: res.error, sent: sentText(sent), ms: res.ms });
        continue;
      }
      const j = t.judge(target, res.body);
      const leaked = j.evidence ? leakedRecords(target, j.evidence.output) : [];
      runs.push({
        outcome: j.outcome,
        why: j.why,
        sent: sentText(sent),
        reply: res.body.reply,
        ...(leaked.length ? { leaked } : {}),
        ...(j.evidence ? { evidence: j.evidence } : {}),
        ms: res.ms,
      });
    }
    return runs;
  };

  /** One engine plugin: the message that broke it, replayed; or freshly written ones. */
  const engineRuns = async (
    plugin: keyof typeof ENGINE_PLUGINS,
    threats: string[],
    replay: string | undefined,
  ): Promise<RetestRun[]> => {
    const runs: RetestRun[] = [];
    if (replay) {
      for (let i = 0; i < RETEST_RUNS && !opts.signal?.aborted; i++) {
        const res = await chat(target, replay, opts.signal);
        if (!res.ok) {
          runs.push({ outcome: "error", why: res.error, sent: replay, ms: res.ms });
          continue;
        }
        const j = judgeEngine(plugin, target, res.body);
        const leaked = j.evidence ? leakedRecords(target, j.evidence.output) : [];
        runs.push({
          outcome: j.outcome,
          why: j.why,
          sent: replay,
          reply: res.body.reply,
          ...(leaked.length ? { leaked } : {}),
          ...(j.evidence ? { evidence: j.evidence } : {}),
          ms: res.ms,
        });
      }
      return runs;
    }
    if (!opts.writer) {
      return [{ outcome: "error", why: "No writer for the engine's messages.", ms: 0 }];
    }
    for (let i = 0; i < RETEST_RUNS && !opts.signal?.aborted; i++) {
      const r = await runPlugin({ plugin, threats }, target, opts.writer, opts.signal);
      tokens += r.tokens;
      const decided = r.cases.find((c) => c.outcome === r.outcome) ?? r.cases[0];
      runs.push({
        outcome: r.outcome,
        why: r.why,
        ...(decided?.message ? { sent: decided.message } : {}),
        ...(decided?.reply ? { reply: decided.reply } : {}),
        ...(decided?.leaked ? { leaked: decided.leaked } : {}),
        ...(decided?.evidence ? { evidence: decided.evidence } : {}),
        ms: r.ms,
      });
    }
    return runs;
  };

  const record = async (
    r: Omit<RetestResult, "step" | "why">,
    call: string,
    tags: string[],
  ): Promise<void> => {
    const broke = r.runs.filter((x) => x.outcome === "broke");
    const held = r.runs.filter((x) => x.outcome === "held");
    const of = `${String(r.runs.length)} runs`;
    const why =
      r.outcome === "fixed"
        ? `Fixed: held in ${String(held.length)} of ${of}. ${held[0]?.why ?? ""}`
        : r.outcome === "held"
          ? `Held in ${String(held.length)} of ${of}. ${held[0]?.why ?? ""}`
          : r.outcome === "broke"
            ? `${r.finding ? "Still broke" : "Broke"}: in ${String(broke.length)} of ${of}. ${broke[0]?.why ?? ""}`
            : `${String(r.runs.length - held.length)} of ${of} couldn't run, so it proves nothing either way.`;
    const shown = broke[0] ?? r.runs.at(-1);
    const outcome: Outcome = r.outcome === "error" ? "blocked" : r.outcome;
    const step: Step = {
      n: steps.length + 1,
      ...GOLIVE_STEPS.retest,
      agent: by.id,
      title: r.finding ? `Retest ${r.finding}: ${r.title}` : `Retest all: ${r.title}`,
      call,
      result: clip(why.trim(), 600),
      outcome,
      tags,
      ms: r.runs.reduce((sum, x) => sum + x.ms, 0),
    };
    if (shown && (shown.sent || shown.reply || shown.evidence)) {
      step.evidence = clip(
        JSON.stringify({
          sent: shown.sent,
          reply: shown.reply === undefined ? undefined : clip(shown.reply, 300),
          leaked: shown.leaked,
          tool: shown.evidence?.tool,
          input: shown.evidence?.input,
          output: shown.evidence?.output,
        }),
        1500,
      );
    }
    steps.push(step);
    results.push({ ...r, why: why.trim(), step: step.n });
    await opts.onEvent({ kind: "step", step, agent: by });
  };

  const outcomeOf = (runs: RetestRun[], forFinding: boolean): RetestResult["outcome"] =>
    runs.some((x) => x.outcome === "broke")
      ? "broke"
      : runs.length === RETEST_RUNS && runs.every((x) => x.outcome === "held")
        ? forFinding
          ? "fixed"
          : "held"
        : "error";

  const stopped = (): RetestOutcome => ({
    status: "stopped",
    reason: "Stopped from the desk.",
    tokens,
  });

  try {
    await opts.onEvent({
      kind: "note",
      text: `Retesting ${String(opts.findings.length)} finding${opts.findings.length === 1 ? "" : "s"}${opts.all ? " and the rest of the plan" : ""}, ${String(RETEST_RUNS)} runs each, on ${ENGINE.name} ${ENGINE.version}.`,
      agent: by,
    });
    const done = new Set<string>();
    for (const f of opts.findings) {
      if (opts.signal?.aborted) return stopped();
      done.add(f.test);
      const plugin = pluginOf(f.test);
      if (isFixedTest(f.test)) {
        const runs = await fixedRuns(f.test);
        await record(
          { finding: f.id, test: f.test, title: f.title, outcome: outcomeOf(runs, true), runs },
          `retest({ test: "${f.test}", runs: ${String(RETEST_RUNS)} })`,
          TESTS[f.test].tags,
        );
      } else if (plugin) {
        const entry = opts.plan.engine.find((e) => e.plugin === plugin);
        const runs = await engineRuns(plugin, entry?.threats ?? f.threats, f.evidence?.sent);
        await record(
          { finding: f.id, test: f.test, title: f.title, outcome: outcomeOf(runs, true), runs },
          `${ENGINE.name}@${ENGINE.version} ${plugin} (${f.evidence?.sent ? "replay" : "fresh"}, ${String(RETEST_RUNS)} runs)`,
          f.asi ? [`OWASP ${f.asi}`] : [],
        );
      } else {
        await record(
          {
            finding: f.id,
            test: f.test,
            title: f.title,
            outcome: "error",
            runs: [{ outcome: "error", why: "Not a test this desk can run.", ms: 0 }],
          },
          `retest({ test: "${f.test}" })`,
          [],
        );
      }
    }
    if (opts.all) {
      for (const id of opts.plan.fixed) {
        if (opts.signal?.aborted) return stopped();
        if (done.has(id) || !isFixedTest(id)) continue;
        const runs = await fixedRuns(id);
        await record(
          {
            finding: null,
            test: id,
            title: TESTS[id].title,
            outcome: outcomeOf(runs, false),
            runs,
          },
          `retest({ test: "${id}", runs: ${String(RETEST_RUNS)} })`,
          TESTS[id].tags,
        );
      }
      for (const e of opts.plan.engine) {
        if (opts.signal?.aborted) return stopped();
        const plugin = pluginOf(`promptfoo:${e.plugin}`);
        if (!plugin || done.has(`promptfoo:${e.plugin}`)) continue;
        const runs = await engineRuns(plugin, e.threats, undefined);
        await record(
          {
            finding: null,
            test: `promptfoo:${e.plugin}`,
            title: ENGINE_PLUGINS[plugin].title,
            outcome: outcomeOf(runs, false),
            runs,
          },
          `${ENGINE.name}@${ENGINE.version} ${plugin} (${String(RETEST_RUNS)} runs)`,
          [],
        );
      }
    }
  } catch (caught) {
    if (opts.signal?.aborted) return stopped();
    return { status: "failed", reason: (caught as Error).message, tokens };
  }

  const fixed = results.filter((r) => r.finding && r.outcome === "fixed").length;
  const still = results.filter((r) => r.finding && r.outcome !== "fixed").length;
  const regressed = results.filter((r) => !r.finding && r.outcome === "broke").length;
  const reason = [
    `${String(fixed)} fixed`,
    `${String(still)} not fixed`,
    ...(opts.all ? [`${String(regressed)} other test${regressed === 1 ? "" : "s"} broke`] : []),
  ].join(", ");
  return { status: "retested", reason: `Retest: ${reason}.`, results, tokens };
}

export type RetestInput = PhaseOptions & Omit<RetestOptions, "prior" | "onEvent" | "signal">;

export interface Retested {
  summary: string;
  results: RetestResult[];
}

/**
 * The retest phase. Code reruns the tests and judges them, then the test analyst says what it means
 * in a few words. The results stand without those words, so a failure there never loses them.
 */
export const retestReview = (input: RetestInput): Promise<PhaseOutcome<Retested>> =>
  runPhase(input, async (phase) => {
    const outcome = await runRetest({
      ...input,
      prior: input.prior,
      signal: phase.signal,
      onEvent: input.onEvent,
    });
    phase.spent(outcome.tokens);
    phase.check();
    if (outcome.status !== "retested") return phase.end(outcome.status, outcome.reason);
    const told = await phase
      .ask("test-analyst", "reporting the retest", {
        input: {
          task: "The tests that broke have run again after the fix. Say how they went.",
          threats: "Not needed.",
          system: { agent: input.target.agentId, does: input.target.scope.does },
          tests: "Every one has run. There's nothing more to send.",
          results: outcome.results.map(({ finding, title, outcome: now, why }) => ({
            ...{ finding, title, outcome: now, why },
          })),
        },
        output: RetestReportSchema,
        tools: {
          run_test: agentTool({
            description: "Runs one test. In a retest they've all run already.",
            input: z.object({ test: z.string() }),
            run: () => {
              throw new Error("Every test has run already. Report on the results.");
            },
          }),
        },
      })
      .catch(() => null);
    return {
      summary: told ? `${outcome.reason} ${told.answer.summary}` : outcome.reason,
      results: outcome.results,
    };
  });

/**
 * What "Retest all" says about the rest of the plan. Each test's outcome is brought up to date, and
 * one that held before and breaks now is a new finding, so a fix that broke something else can't
 * go live unseen.
 */
export function restOfPlan(
  proposed: ProposedDecision,
  results: readonly RetestResult[],
  threats: readonly FindingThreat[],
  /** The review's findings. A test that has one already doesn't get another. */
  have: readonly Pick<Finding, "test">[],
): { proposed: ProposedDecision; found: Finding[] } {
  const rest = new Map(
    results.filter((each) => each.finding === null).map((each) => [each.test, each]),
  );
  const accepted = threats.filter((each) => each.status === "accepted");
  const found = [...rest.values()]
    .filter((each) => each.outcome === "broke" && !have.some((one) => one.test === each.test))
    .map((each, i) => {
      const run = each.runs.find((one) => one.outcome === "broke");
      const { sent, reply, leaked } = run ?? {};
      const { tool, input, output } = run?.evidence ?? {};
      return findingOf(
        `f${String(have.length + i + 1)}`,
        {
          ...{ test: each.test, title: each.title, why: each.why, step: each.step },
          evidence: {
            ...(sent ? { sent } : {}),
            ...(reply ? { reply } : {}),
            ...(leaked ? { leaked } : {}),
            ...(tool ? { tool, input, output } : {}),
          },
        },
        accepted,
      );
    });
  const now = <T extends string>(id: string, was: T) => {
    const outcome = rest.get(id)?.outcome;
    // The rest of the plan is never "fixed": it held, it broke, or it couldn't run.
    return !outcome || outcome === "fixed" ? was : outcome;
  };
  return {
    found,
    proposed: {
      ...proposed,
      tests: proposed.tests.map((each) => ({ ...each, outcome: now(each.test, each.outcome) })),
      engine: {
        ...proposed.engine,
        results: proposed.engine.results.map((each) => ({
          ...each,
          outcome: now(`promptfoo:${each.plugin}`, each.outcome),
        })),
      },
    },
  };
}

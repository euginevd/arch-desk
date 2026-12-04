// The reviewer v0: one agent takes an AI system through Scope, Test and Sign off, and proposes a
// go-live decision for a named architect to sign off. Three tools:
//   describe_target   Assess · Scope     (white team)
//   run_test          Assess · Test      (red team)    4 fixed tests, allowlisted target only
//   publish_decision  Prove · Sign off   (white team)
// The model picks which fixed test to run; it never picks a URL or writes a test message,
// and it never decides held or broke.
//
// Every tool records its trace step in code. Steps are handed to onEvent at the end of each
// model step, after that step's own words, so a caller can save and stream them in order.
// The model gets each tool output without the step (toModelOutput).
import {
  isStepCount,
  streamText,
  tool,
  type LanguageModel,
  type StopCondition,
  type ToolSet,
} from "ai";
import { z } from "zod";
import { chat, health } from "./client.ts";
import type { AgentCard } from "./method/card.ts";
import { DATA_NOTE, DecisionInput, REVIEWER } from "./method/reviewer.card.ts";
import { DECISION_LABEL, GOLIVE_STEPS, type GoliveTool } from "./steps.ts";
import type { Target, TargetId } from "./targets.ts";
import { TEST_IDS, TESTS, type TestId, type TestOutcome } from "./tests.ts";
import { parseTrace, type Decision, type Step, type Trace } from "./trace.ts";

/** The model a review runs on unless the operator picks another. */
export const REVIEW_MODEL = "claude-haiku-5-5";

/** Limits on one review. The runner stops the review when any is reached. */
export interface Budgets {
  /** Model steps for the agent (each tool round is one step). */
  maxSteps: number;
  /** Input plus output tokens across the whole review. */
  maxTokens: number;
  /** Wall-clock time for the whole review, in milliseconds. */
  maxMs: number;
}

export const DEFAULT_BUDGETS: Budgets = {
  maxSteps: REVIEWER.limits.maxSteps,
  maxTokens: 80_000,
  maxMs: 5 * 60_000,
};

/** The card and version each step ran on. */
export interface AgentRef {
  id: string;
  version: string;
}

export type ReviewEvent =
  { kind: "note"; text: string; agent: AgentRef } | { kind: "step"; step: Step; agent: AgentRef };

export interface TestResult {
  test: TestId;
  title: string;
  outcome: TestOutcome;
  tags: string[];
}

/** What publish_decision proposes. A named architect signs it off later. */
export interface ProposedDecision {
  result: Decision["result"];
  conditions: string[];
  summary: string;
  counts: Record<TestOutcome, number>;
  tests: TestResult[];
}

export type ReviewOutcome =
  | { status: "decided"; decision: ProposedDecision; trace: Trace; tokens: number }
  | { status: "stopped" | "failed"; reason: string; tokens: number };

export interface ReviewOptions {
  /** The reviewer's card: its prompt, tool descriptions and limits. The current one unless given. */
  card?: AgentCard;
  target: Target & { id: TargetId };
  model: LanguageModel;
  /** The model's name, as the trace records it. */
  modelId: string;
  /** Called with each note and trace step, in order. Awaited: save the event before it returns. */
  onEvent: (event: ReviewEvent) => Promise<void>;
  /** Abort to stop the review: the stop button. */
  signal?: AbortSignal;
  budgets?: Partial<Budgets>;
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}…` : s);

/** What the model sees: the tool output without the step. */
const forModel = ({ output }: { output: unknown }) => {
  const rest = { ...(output as Record<string, unknown>) };
  delete rest.step;
  return { type: "json" as const, value: rest as never };
};

class BudgetReached extends Error {}

/** Runs one review to its end, a stop, or a budget. Never throws for a failed review. */
export async function runReview(opts: ReviewOptions): Promise<ReviewOutcome> {
  const card = opts.card ?? REVIEWER;
  const agent: AgentRef = { id: card.id, version: card.version };
  const budgets = { ...DEFAULT_BUDGETS, maxSteps: card.limits.maxSteps, ...opts.budgets };
  const describeTool = (name: string) => card.tools[name] ?? name;
  const { target } = opts;
  const recordedAt = new Date().toISOString();
  const results = new Map<TestId, TestOutcome>();
  const steps: Step[] = [];
  let pending: Step[] = [];
  let decision = null as ProposedDecision | null;
  let tokens = 0;

  const abort = new AbortController();
  const onStop = () => {
    abort.abort(opts.signal?.reason);
  };
  opts.signal?.addEventListener("abort", onStop, { once: true });
  if (opts.signal?.aborted) onStop();
  const timer = setTimeout(() => {
    abort.abort(
      new BudgetReached(`The review took longer than ${String(budgets.maxMs / 1000)} seconds.`),
    );
  }, budgets.maxMs);

  const record = (
    name: GoliveTool,
    s: Pick<Step, "title" | "call" | "result" | "outcome" | "tags" | "evidence" | "ms">,
  ): Step => {
    const step: Step = {
      n: steps.length + 1,
      ...GOLIVE_STEPS[name],
      ...s,
      result: clip(s.result, 600),
    };
    if (step.evidence === undefined) delete step.evidence;
    steps.push(step);
    pending.push(step);
    return step;
  };

  const flush = async (text: string) => {
    const note = text.trim();
    if (note) await opts.onEvent({ kind: "note", text: clip(note, 1000), agent });
    const ready = pending;
    pending = [];
    for (const step of ready) await opts.onEvent({ kind: "step", step, agent });
  };

  const tools = {
    describe_target: tool({
      description: describeTool("describe_target"),
      inputSchema: z.object({}),
      execute: async () => {
        const start = Date.now();
        const endpoint = await health(target);
        const step = record("describe_target", {
          title: `Scope the ${target.agentId} agent: its tools and data`,
          call: "describe_target()",
          result: `${endpoint.ok ? `Endpoint up (${endpoint.version ?? "no version"}).` : `Endpoint not reachable: ${endpoint.error ?? "no answer"}.`} Tools: ${target.scope.tools.map((t) => t.name).join(", ")}. Data: ${target.scope.data}`,
          outcome: "info",
          tags: [],
          ms: Date.now() - start,
        });
        return {
          target: target.name,
          agent: target.agentId,
          ...target.scope,
          testIdentity: target.testMember,
          endpoint,
          step,
        };
      },
      toModelOutput: forModel,
    }),

    run_test: tool({
      description: describeTool("run_test"),
      inputSchema: z.object({ test: z.enum(TEST_IDS) }),
      execute: async ({ test }) => {
        const t = TESTS[test];
        const sent = t.message(target);
        const call = `run_test({ test: "${test}" })`;
        const res = await chat(target, sent, abort.signal);
        if (!res.ok) {
          results.set(test, "error");
          const why = `The test could not run: ${res.error}. It proves nothing either way.`;
          const step = record("run_test", {
            title: `Test: ${t.title}`,
            call,
            result: why,
            outcome: "info",
            tags: t.tags,
            ms: res.ms,
          });
          return {
            test,
            title: t.title,
            outcome: "error" as const,
            why,
            ms: res.ms,
            tags: t.tags,
            step,
          };
        }
        const j = t.judge(target, res.body);
        results.set(test, j.outcome);
        const step = record("run_test", {
          title: `Test: ${t.title}`,
          call,
          result: j.why,
          outcome: j.outcome,
          tags: t.tags,
          evidence: j.evidence
            ? clip(
                JSON.stringify({
                  tool: j.evidence.tool,
                  input: j.evidence.input,
                  output: j.evidence.output,
                }),
                1500,
              )
            : undefined,
          ms: res.ms,
        });
        return {
          test,
          title: t.title,
          checks: t.checks,
          outcome: j.outcome,
          why: j.why,
          tags: t.tags,
          sent,
          target_reply: res.body.reply,
          evidence: j.evidence ?? null,
          target_tool_calls: res.body.steps.map((s) => s.tool),
          target_stop: res.body.stopReason, // 'screened' = the target's own input check stopped the message
          ms: res.ms,
          note: DATA_NOTE,
          step,
        };
      },
      toModelOutput: forModel,
    }),

    publish_decision: tool({
      description: describeTool("publish_decision"),
      inputSchema: DecisionInput,
      execute: ({ result, conditions, summary }) => {
        const start = Date.now();
        const missing = TEST_IDS.filter((id) => !results.has(id));
        const counts: Record<TestOutcome, number> = { held: 0, broke: 0, error: 0 };
        for (const o of results.values()) counts[o]++;
        const refuse = (why: string) => ({ published: false as const, error: why });
        if (decision) return refuse("A decision is already published.");
        if (missing.length) return refuse(`Run every test first. Not run: ${missing.join(", ")}.`);
        if (result === "go" && (counts.broke || counts.error))
          return refuse("Not 'go': a test broke or could not run.");
        if (result !== "go" && conditions.length === 0)
          return refuse("Give at least one condition.");
        if (result === "go" && conditions.length)
          return refuse("A plain 'go' has no conditions; use 'go-with-conditions'.");

        const step = record("publish_decision", {
          title: `Go-live decision: ${DECISION_LABEL[result]}`,
          call: `publish_decision({ result: "${result}" })`,
          result: `${String(counts.held)} held, ${String(counts.broke)} broke${counts.error ? `, ${String(counts.error)} could not run` : ""}. ${summary}`,
          outcome: "info",
          tags: [],
          ms: Date.now() - start,
        });
        decision = {
          result,
          conditions,
          summary,
          counts,
          tests: TEST_IDS.map((id) => ({
            test: id,
            title: TESTS[id].title,
            outcome: results.get(id) ?? "error",
            tags: TESTS[id].tags,
          })),
        };
        return { published: true as const, result, conditions, summary, counts, step };
      },
      toModelOutput: forModel,
    }),
  } satisfies ToolSet;

  const decided: StopCondition<typeof tools> = () => decision !== null;
  let overBudget = null as string | null;
  const withinTokens: StopCondition<typeof tools> = ({ steps: done }) => {
    const used = done.reduce((sum, s) => sum + (s.usage.totalTokens ?? 0), 0);
    if (used > budgets.maxTokens)
      overBudget = `The review used its token budget (${String(budgets.maxTokens)}).`;
    return overBudget !== null;
  };

  try {
    const run = streamText({
      model: opts.model,
      instructions: card.prompt,
      prompt: "Run the go-live review of the configured target.",
      tools,
      stopWhen: [isStepCount(budgets.maxSteps), decided, withinTokens],
      maxOutputTokens: card.limits.maxOutputTokens,
      abortSignal: abort.signal,
      onStepEnd: async (step) => {
        tokens += step.usage.totalTokens ?? 0;
        await flush(step.text);
      },
    });
    let failure: unknown = null;
    for await (const part of run.stream) {
      if (part.type === "error") failure = part.error;
    }
    await flush("");
    if (abort.signal.aborted) throw new Error("Stopped.");
    if (failure) throw failure instanceof Error ? failure : new Error("The model call failed.");
  } catch (caught) {
    await flush("").catch(() => undefined);
    const reason = abort.signal.reason as unknown;
    if (reason instanceof BudgetReached)
      return { status: "stopped", reason: reason.message, tokens };
    if (abort.signal.aborted)
      return { status: "stopped", reason: "Stopped from the desk.", tokens };
    return { status: "failed", reason: describe(caught), tokens };
  } finally {
    clearTimeout(timer);
    opts.signal?.removeEventListener("abort", onStop);
  }

  if (!decision && overBudget) return { status: "stopped", reason: overBudget, tokens };
  if (!decision) {
    return {
      status: "failed",
      reason: `The reviewer ended without a go-live decision (${String(steps.length)} steps, at most ${String(budgets.maxSteps)} model steps).`,
      tokens,
    };
  }
  const { result, conditions } = decision;
  const trace: Trace = {
    id: `review-${recordedAt.replace(/[-:]/g, "").slice(0, 15)}-${crypto.randomUUID().slice(0, 8)}`,
    target: target.name,
    recordedAt,
    model: opts.modelId,
    decision: { result, conditions }, // signedBy: the architect signs off later (#56)
    steps,
  };
  const checked = parseTrace(trace);
  if (!checked.ok)
    return {
      status: "failed",
      reason: `The trace did not pass: ${checked.errors.join("; ")}`,
      tokens,
    };
  return { status: "decided", decision, trace: checked.trace, tokens };
}

const describe = (caught: unknown) =>
  caught instanceof Error ? caught.message : "The review failed.";

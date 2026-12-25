import {
  type Agent,
  type AgentTool,
  forJob,
  type Json,
  type LanguageModel,
  type Refusal,
  runAgent,
  runWorkflow,
} from "@arch-desk/engine";
import type { z } from "zod";
import type { EngineResult } from "./engine.ts";
import { GOLIVE_STEPS, type GoliveTool } from "./steps.ts";
import { type Analyst, analyst, type LeadJob } from "./team.ts";
import type { TestId, TestOutcome } from "./tests.ts";
import type { Decision, Step } from "./trace.ts";

// What every phase of a go-live review shares: who did what, the limits, and how an analyst is
// asked for its part. The phases are plan.ts, run-tests.ts, fixes.ts, retest.ts and go-live.ts.
// Code sends each test, judges it and sets every level and result. The analysts choose and explain.

/** Limits on one phase. It stops when either is reached. */
export interface Budgets {
  /** Input plus output tokens, across the phase's agents. */
  maxTokens: number;
  /** Wall-clock time, in milliseconds. */
  maxMs: number;
}
export const DEFAULT_BUDGETS: Budgets = { maxTokens: 400_000, maxMs: 15 * 60_000 };

/** The agent and version each step ran on. */
export interface AgentRef {
  id: string;
  version: string;
}

export type ReviewEvent =
  { kind: "note"; text: string; agent: AgentRef } | { kind: "step"; step: Step; agent: AgentRef };

/** A test's outcome, or "not-tested" when the system has no test endpoint. */
export type ResultOutcome = TestOutcome | "not-tested";

export interface TestResult {
  test: TestId;
  title: string;
  outcome: ResultOutcome;
  tags: string[];
}

/** Where the tests leave the system. Code works it out, and a reviewer decides later. */
export interface ProposedDecision {
  result: Decision["result"];
  conditions: string[];
  summary: string;
  counts: Record<ResultOutcome, number>;
  tests: TestResult[];
  /** The test engine's runs, and the version that ran them. */
  engine: { name: string; version: string; results: EngineResult[] };
}

/** A fix or a guardrail for one finding. Someone has to approve it, and then make it. */
export interface Proposal {
  id: string;
  finding: string;
  kind: "fix" | "guardrail";
  /** The file a fix changes. For a guardrail, "config" or "code". */
  target: string;
  /** A unified diff, or the config change. */
  change: string;
  explanation: string;
  /** The trace step that recorded it. */
  step: number;
}

export interface PhaseOptions {
  /** The model each analyst runs on. */
  modelFor: (agent: Agent) => LanguageModel;
  /** The steps the phases before it saved. Numbering carries on. */
  prior: readonly Step[];
  /** Called with each note and step, in order. Save it before it returns. */
  onEvent: (event: ReviewEvent) => Promise<void>;
  /** The stop button. */
  signal?: AbortSignal;
  budgets?: Partial<Budgets>;
}

export type PhaseOutcome<T> =
  | { status: "done"; value: T; tokens: number }
  /** Stopped: a person, or a limit. Failed: an analyst couldn't give an answer. */
  | { status: "stopped" | "failed"; reason: string; tokens: number };

/** The reason when a person stopped it. Every other stop is a limit. */
export const STOPPED_BY_PERSON = "Stopped from the desk.";

class Ended extends Error {
  readonly status: "stopped" | "failed";
  constructor(status: Ended["status"], reason: string) {
    super(reason);
    this.status = status;
  }
}

const LIMITS: readonly Refusal[] = ["step-limit", "output-limit", "token-limit", "time-limit"];
export const clip = (text: string, most: number) =>
  text.length > most ? `${text.slice(0, most)}…` : text;
export const refOf = (agent: Agent): AgentRef => ({ id: agent.name, version: agent.version });
export const agentLabel = (name: string) => name.replaceAll("-", " ");

export interface Phase {
  steps: readonly Step[];
  signal: AbortSignal;
  /** Notes tokens spent outside an agent, by the test engine's writer. */
  spent: (tokens: number) => void;
  note: (text: string, by: AgentRef) => Promise<void>;
  record: (
    tool: GoliveTool,
    by: AgentRef,
    step: Pick<Step, "title" | "result"> & Partial<Step>,
  ) => Promise<Step>;
  /**
   * Asks one analyst for its part, or for one of its other jobs. It's tried twice. Without an
   * answer, the phase ends.
   */
  ask: <T>(
    name: Analyst,
    doing: string,
    given: {
      input: Record<string, unknown>;
      output: z.ZodType<T>;
      tools?: Record<string, AgentTool>;
      job?: LeadJob;
    },
  ) => Promise<{ answer: T; by: AgentRef }>;
  /** Ends the phase, saying why. */
  end: (status: "stopped" | "failed", reason: string) => never;
  /** Ends the phase now if it was stopped or reached a limit. */
  check: () => void;
}

/** Runs one phase to its end, a stop or a limit. Throws only when saving an event does. */
export async function runPhase<T>(
  opts: PhaseOptions,
  work: (phase: Phase) => Promise<T>,
): Promise<PhaseOutcome<T>> {
  const budgets = { ...DEFAULT_BUDGETS, ...opts.budgets };
  const late = AbortSignal.timeout(budgets.maxMs);
  const signal = opts.signal ? AbortSignal.any([opts.signal, late]) : late;
  const steps: Step[] = [...opts.prior];
  let tokens = 0;

  const check = () => {
    if (opts.signal?.aborted) throw new Ended("stopped", STOPPED_BY_PERSON);
    if (late.aborted) {
      const seconds = String(budgets.maxMs / 1000);
      throw new Ended("stopped", `The review took longer than ${seconds} seconds.`);
    }
    if (tokens > budgets.maxTokens) {
      const most = String(budgets.maxTokens);
      throw new Ended("stopped", `The review used its token budget (${most}).`);
    }
  };

  // One at a time, so what's saved is in the order it happened.
  let saving = Promise.resolve();
  const tell = (event: ReviewEvent) => (saving = saving.then(() => opts.onEvent(event)));

  const phase: Phase = {
    steps,
    signal,
    check,
    end(status, reason) {
      throw new Ended(status, reason);
    },
    spent: (more) => {
      tokens += more;
    },
    note: (text, agent) => tell({ kind: "note", text: clip(text, 1000), agent }),
    async record(tool, by, given) {
      const { result, evidence, ...rest } = given;
      const step: Step = {
        outcome: "info",
        tags: [],
        ms: 0,
        ...rest,
        ...GOLIVE_STEPS[tool],
        n: steps.length + 1,
        agent: by.id,
        result: clip(result, 600),
        ...(evidence === undefined ? {} : { evidence: clip(evidence, 1500) }),
      };
      steps.push(step);
      await tell({ kind: "step", step, agent: by });
      return step;
    },
    async ask(name, doing, { input, output, tools, job }) {
      check();
      const whole = analyst(name);
      const agent = job ? forJob(whole, job) : whole;
      if (!agent) {
        throw new Ended("failed", `${whole.ref} can't do this part. Pick a newer version of it.`);
      }
      const by = refOf(agent);
      const last: { refusal: Refusal | null } = { refusal: null };
      // Kept in memory: a phase that loses its engine starts again from its beginning.
      const saved: Record<string, Json> = {};
      const outcome = await runWorkflow({
        store: {
          load: () => Promise.resolve(saved),
          save: (step, result) => {
            saved[step] = result;
            return Promise.resolve();
          },
        },
        signal,
        steps: [
          {
            name: doing,
            // The agent has its own time limit, and this one is only a backstop.
            timeoutMs: (agent.limits.minutes + 1) * 60_000,
            async run(context) {
              const run = await runAgent({
                agent,
                model: opts.modelFor(agent),
                signal: context.signal,
                input,
                output,
                tools,
                onEvent: (event) =>
                  event.kind === "note" ? phase.note(event.text, by) : undefined,
              });
              tokens += run.tokens.total;
              if (!run.ok) {
                last.refusal = run.refusal;
                throw new Error(run.problem);
              }
              return run.answer as Json;
            },
          },
        ],
      });
      check();
      if (outcome.status !== "done") {
        const why = outcome.status === "gap" ? (outcome.gaps[0]?.reason ?? "") : "It was stopped.";
        throw new Ended(
          last.refusal !== null && LIMITS.includes(last.refusal) ? "stopped" : "failed",
          `The ${agentLabel(name)} failed twice while ${doing}. ${why}`.trim(),
        );
      }
      return { answer: outcome.results[doing] as never, by };
    },
  };

  try {
    return { status: "done", value: await work(phase), tokens };
  } catch (error) {
    if (error instanceof Ended) return { status: error.status, reason: error.message, tokens };
    throw error;
  }
}

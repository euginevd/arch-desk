import {
  type Agent,
  type AgentRun,
  type Json,
  type LanguageModel,
  type Refusal,
  runAgent,
  runWorkflow,
  type StepContext,
  type StepStore,
  type WorkflowStep,
} from "@arch-desk/engine";
import type { PlanDraft, Task } from "@arch-desk/schemas";
import type { z } from "zod";
import {
  type Costs,
  costsSchema,
  type Findings,
  findingsSchema,
  type Join,
  joinSchema,
  type Roadmap,
  roadmapSchema,
  type Scope,
  scopeSchema,
} from "./answers.ts";
import { draftFrom, findingsFrom } from "./draft.ts";
import {
  checkInput,
  type Checks,
  complete,
  draftInput,
  foundText,
  orderInput,
  scopeInput,
  totalsText,
} from "./handout.ts";
import {
  type Checker,
  CHECKERS,
  LEAD,
  planner,
  type Planner,
  type PlanInput,
  ROADMAP,
} from "./team.ts";

// One portfolio plan, from the list to the draft (docs/planners.md 2). The list has already been
// gathered by plain code. Each step's answer is saved as it lands, so a restart loses one step.

export interface PlanOptions {
  /** The model each agent runs on. */
  modelFor: (agent: Agent) => LanguageModel;
  store: StepStore;
  signal?: AbortSignal;
  /** What was saved before a restart. */
  tasks?: readonly Task[];
  /** Called after each run of an agent, whether it answered or not. */
  onRun?: (step: string, run: AgentRun<unknown>) => void;
  /** Called whenever an agent starts, ends or fails, one call at a time. */
  onProgress?: (tasks: Task[]) => void | Promise<void>;
}

export type PlanOutcome =
  | { status: "drafted"; draft: PlanDraft; tasks: Task[] }
  /** An agent failed twice. No plan is written, and nothing is guessed to fill the gap. */
  | {
      status: "stopped";
      gaps: string[];
      /** An agent reached one of its own limits, rather than failing some other way. */
      atLimit: boolean;
      tasks: Task[];
    }
  /** The caller stopped it. */
  | { status: "interrupted" };

/** An answer with what it took to get it, as a step saves it. */
interface Saved<T> {
  answer: T;
  agent: string;
  model: string;
  at: string;
}

const LIMITS: readonly Refusal[] = ["step-limit", "output-limit", "token-limit", "time-limit"];
export const SCOPE = "scope";
export const DRAFT = "draft";
const WHAT: Record<string, string> = {
  [SCOPE]: "handing out the work",
  [DRAFT]: "writing the plan",
};
/** Every step, in order. The three checkers run side by side. */
export const PLAN_STEPS = [SCOPE, ...CHECKERS, ROADMAP, DRAFT] as const;
const agentOf = (step: string) =>
  planner(step === SCOPE || step === DRAFT ? LEAD : (step as Planner));

/** One checker's look at the whole list. The scoring uses it too, so both run the same thing. */
export function checkList(given: {
  agent: Agent;
  name: Checker;
  input: PlanInput;
  brief: { rules: readonly string[]; focus: string };
  model: LanguageModel;
  signal?: AbortSignal;
}): Promise<AgentRun<Findings | Costs>> {
  const { agent, name, input, brief, model, signal } = given;
  // Only what it was given counts, so a rule kept from it can't be cited.
  const own = { ...input, rules: input.rules.filter((rule) => brief.rules.includes(rule.id)) };
  const output: z.ZodType<Findings | Costs> =
    name === "cost-planner"
      ? costsSchema(own, totalsText(input))
      : // "Within 12 months" is in its brief, so it may say it back.
        findingsSchema(name, own, checkInput(name, input, brief).today as string);
  return runAgent({ agent, model, signal, input: checkInput(name, input, brief), output });
}

export async function planPortfolio(input: PlanInput, opts: PlanOptions): Promise<PlanOutcome> {
  const tasks = new Map<string, Task>(opts.tasks?.map((task) => [task.step, task]));
  let telling = Promise.resolve();
  const tell = () => {
    const now = [...tasks.values()];
    telling = telling.then(() => opts.onProgress?.(now));
    return telling;
  };
  const change = (step: string, to: Partial<Task>) => {
    const agent = agentOf(step);
    const was: Task = tasks.get(step) ?? {
      step,
      agent: agent.ref,
      model: agent.model,
      status: "waiting",
      attempts: 0,
      startedAt: null,
      finishedAt: null,
      tokens: 0,
      problem: null,
    };
    tasks.set(step, { ...was, ...to });
  };
  for (const step of PLAN_STEPS) change(step, {});
  // A worker can stop after a step is saved and before its progress is, so the steps are read first.
  for (const [step, result] of Object.entries(await opts.store.load())) {
    const { agent, at } = result as unknown as Saved<unknown>;
    change(step, { status: "done", agent, finishedAt: at, problem: null });
  }

  /** Why each step's last try gave no answer. */
  const refused = new Map<string, Refusal>();
  /** A step that runs one agent. A refusal is a failure, so the step is tried once more. */
  const step = <T>(
    name: string,
    run: (agent: Agent, context: StepContext) => Promise<AgentRun<T>>,
  ): WorkflowStep => ({
    name,
    // The agent has its own time limit, and this one is only a backstop.
    timeoutMs: (agentOf(name).limits.minutes + 1) * 60_000,
    async run(context) {
      const done = await run(agentOf(name), context);
      opts.onRun?.(name, done);
      const used = (tasks.get(name)?.tokens ?? 0) + done.tokens.total;
      change(name, { tokens: used, model: done.model, agent: done.agent });
      if (!done.ok) {
        refused.set(name, done.refusal);
        throw new Error(done.problem);
      }
      const saved: Saved<T> = {
        answer: done.answer,
        agent: done.agent,
        model: done.model,
        at: new Date().toISOString(),
      };
      return saved as unknown as Json;
    },
  });
  const ask = <T>(
    agent: Agent,
    given: Record<string, unknown>,
    output: z.ZodType<T>,
    signal: AbortSignal,
  ) => runAgent({ agent, model: opts.modelFor(agent), signal, input: given, output });

  const outcome = await runWorkflow({
    store: opts.store,
    signal: opts.signal,
    async onEvent(event) {
      const at = new Date().toISOString();
      if (event.kind === "started") {
        change(event.step, {
          status: "running",
          attempts: event.attempt,
          startedAt: at,
          finishedAt: null,
        });
      } else if (event.kind === "saved") {
        change(event.step, { status: "done", finishedAt: at, problem: null });
      } else {
        const problem = event.reason.slice(0, 4000) || "No reason given.";
        change(event.step, {
          problem,
          ...(event.kind === "failed" ? { status: "failed" as const, finishedAt: at } : {}),
        });
      }
      await tell();
    },
    steps: [
      step(SCOPE, async (agent, { signal }): Promise<AgentRun<Scope>> => {
        const run = await ask(agent, scopeInput(input), scopeSchema(input), signal);
        return run.ok ? { ...run, answer: complete(run.answer.planners, input) } : run;
      }),
      {
        parallel: CHECKERS.map((name) =>
          step(name, (agent, { results, signal }) => {
            const brief = answerIn<Scope>(results, SCOPE).answer.find(
              (each) => each.agent === name,
            );
            if (!brief) throw new Error(`There's no brief for the ${name}.`);
            return checkList({ agent, name, input, brief, model: opts.modelFor(agent), signal });
          }),
        ),
      },
      step(ROADMAP, (agent, { results, signal }) => {
        const { findings, found } = foundIn(results, input);
        return ask(agent, orderInput(input, found), roadmapSchema(input, findings, found), signal);
      }),
      step(DRAFT, (agent, { results, signal }) => {
        const { found } = foundIn(results, input);
        const { answer: roadmap } = answerIn<Roadmap>(results, ROADMAP);
        const given = `${found}\n${totalsText(input)}`;
        return ask(
          agent,
          draftInput(input, found, roadmap),
          joinSchema(input, roadmap, given),
          signal,
        );
      }),
    ],
  });
  await telling;

  if (outcome.status === "stopped") return { status: "interrupted" };
  if (outcome.status === "gap") {
    const gaps = outcome.gaps.map(({ step: name, reason }) => {
      const doing = WHAT[name];
      return `The ${agentOf(name).name.replace("-", " ")} failed twice${doing ? ` while ${doing}` : ""}. ${reason}`;
    });
    const atLimit = outcome.gaps.some(({ step: name }) => {
      const refusal = refused.get(name);
      return refusal !== undefined && LIMITS.includes(refusal);
    });
    return { status: "stopped", gaps, atLimit, tasks: [...tasks.values()] };
  }
  const { checks, findings } = foundIn(outcome.results, input);
  const join = answerIn<Join>(outcome.results, DRAFT);
  return {
    status: "drafted",
    tasks: [...tasks.values()],
    draft: draftFrom({
      input,
      checks,
      findings,
      roadmap: answerIn<Roadmap>(outcome.results, ROADMAP).answer,
      join: join.answer,
      draftedBy: join.agent,
      at: join.at,
    }),
  };
}

function answerIn<T>(results: StepContext["results"], step: string): Saved<T> {
  const saved = results[step] as unknown as Saved<T> | undefined;
  if (!saved) throw new Error(`The answer from ${step} is missing.`);
  return saved;
}

/** What the three handed over, as the steps saved it, and as the next planners read it. */
function foundIn(results: StepContext["results"], input: PlanInput) {
  const checks: Checks = {
    application: answerIn<Findings>(results, "application-planner"),
    technology: answerIn<Findings>(results, "technology-planner"),
    cost: answerIn<Costs>(results, "cost-planner"),
  };
  const findings = findingsFrom(checks, input);
  return { checks, findings, found: foundText(findings, checks) };
}

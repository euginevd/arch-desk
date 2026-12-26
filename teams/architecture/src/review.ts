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
import {
  agentWords,
  type Answer,
  type Brief,
  type Finding,
  type NewFinding,
  type Rule,
  type System,
  type Task,
} from "@arch-desk/schemas";
import type { z } from "zod";
import {
  complete,
  handInSchema,
  type Join,
  joinSchema,
  type Plan,
  planSchema,
  toAnswer,
} from "./answers.ts";
import type { Drafted } from "./draft.ts";
import {
  briefsFrom,
  draftedFrom,
  joinInput,
  type PartAnswer,
  partInput,
  planInput,
  raisedIn,
  rulesFor,
} from "./handout.ts";
import { KNOWN_SYSTEMS, othersThan, systemsText, withSystems } from "./known-systems.ts";
import {
  architect,
  type Architect,
  ARCHITECTS,
  CHIEF,
  type ReviewedDesign,
  seesPdf,
  textFor,
} from "./team.ts";

// One review of one design, from the plan to the draft (docs/ai-reviewers.md 2). Intake has already
// passed. The four steps in the middle run side by side, and each result is saved as it lands.

export interface ReviewInput {
  design: ReviewedDesign;
  rules: readonly Rule[];
  /** Every system the organisation runs. Left out when Portfolio Team is off. */
  systems?: readonly System[];
  /** The approved pattern a low-risk design says it follows. One agent then checks it first. */
  follows?: string | null;
  /** The version before's findings that were open or accepted, and what was decided. */
  earlier?: {
    findings: readonly Finding[];
    decisions: readonly string[];
    /** What the project team says it fixed, by finding id. A claim, so the design has to show it. */
    claims?: Readonly<Record<string, string>>;
  };
}

/** What one reviewer handed over, before the chief reviewer joins the four. */
export interface HandedOver {
  architect: Architect;
  /** The agent and its version. */
  agent: string;
  at: string;
  checked: string;
  findings: NewFinding[];
}

/** How a review is going. */
export interface Progress {
  tasks: Task[];
  briefs: Brief[];
  /** What each reviewer has handed over so far. */
  answers: HandedOver[];
}

export interface ReviewOptions {
  /** The model each agent runs on. */
  modelFor: (agent: Agent) => LanguageModel;
  store: StepStore;
  signal?: AbortSignal;
  /** What was saved before a restart. */
  tasks?: readonly Task[];
  /** Called after each run of an agent, whether it answered or not. */
  onRun?: (step: string, run: AgentRun<unknown>) => void;
  /** Called whenever an agent starts, ends or fails, one call at a time. */
  onProgress?: (now: Progress) => void | Promise<void>;
}

export type ReviewOutcome =
  | (Drafted & { status: "drafted"; briefs: Brief[]; tasks: Task[] })
  /** An agent failed twice. No draft is written, and nothing is guessed to fill the gap. */
  | {
      status: "stopped";
      gaps: string[];
      /** An agent reached one of its own limits, rather than failing some other way. */
      atLimit: boolean;
      briefs: Brief[];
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
const PLAN = "plan";
const JOIN = "join";
/** The one check a low-risk design gets when it follows an approved pattern. */
export const FAST = "fast";
const FAST_AGENT: Architect = "solution-architect";
const agentOf = (step: string) =>
  architect(
    step === PLAN || step === JOIN ? CHIEF : step === FAST ? FAST_AGENT : (step as Architect),
  );
const WHAT: Record<string, string> = { [PLAN]: "planning the review", [JOIN]: "writing the draft" };

/** One reviewer's review of its part. The scoring uses it too, so both run the same thing. */
export async function reviewPart(given: {
  agent: Agent;
  name: Architect;
  design: ReviewedDesign;
  rules: readonly Rule[];
  focus: string;
  /** The organisation's list. Only the enterprise reviewer uses it. */
  systems?: readonly System[];
  model: LanguageModel;
  signal?: AbortSignal;
}): Promise<AgentRun<Answer>> {
  const { agent, name, design, rules, focus, model, signal } = given;
  const known = name === "enterprise-architect" ? othersThan(design.id, given.systems ?? []) : [];
  const run = await runAgent({
    agent: known.length ? withSystems(agent) : agent,
    model,
    signal,
    input: {
      ...partInput({ name, design, rules, focus }),
      ...(known.length && { [KNOWN_SYSTEMS]: systemsText(known) }),
    },
    ...(design.pdfs?.length && seesPdf(name) && { files: design.pdfs }),
    output: handInSchema({ rules, text: textFor(name, design) }),
  });
  return run.ok ? { ...run, answer: toAnswer(run.answer) } : run;
}

export async function reviewDesign(
  input: ReviewInput,
  opts: ReviewOptions,
): Promise<ReviewOutcome> {
  const { design, rules } = input;
  const earlier = input.earlier?.findings ?? [];
  const claims = input.earlier?.claims ?? {};
  const tasks = new Map<string, Task>(opts.tasks?.map((task) => [task.step, task]));
  const handed = new Map<Architect, HandedOver>();
  let briefs: Brief[] = [];

  let telling = Promise.resolve();
  const tell = () => {
    const now = {
      tasks: [...tasks.values()],
      briefs,
      answers: ARCHITECTS.flatMap((name) => handed.get(name) ?? []),
    };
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
  // A second look at a design that came back is always a full one.
  const pattern = earlier.length ? undefined : rules.find((each) => each.id === input.follows);
  const full = () => {
    tasks.delete(FAST);
    handed.clear();
    for (const step of [PLAN, ...ARCHITECTS, JOIN]) change(step, {});
  };
  if (pattern) change(FAST, {});
  else full();

  /** Notes what a saved step says about how far the review is. */
  const landed = (name: string, result: Json) => {
    const { answer, agent, at } = result as unknown as Saved<unknown>;
    change(name, { status: "done", finishedAt: at, problem: null });
    const own = name === FAST ? FAST_AGENT : ARCHITECTS.find((each) => each === name);
    if (!own) return;
    const { checked, findings } = answer as Answer;
    handed.set(own, { architect: own, agent, at, checked, findings });
  };
  // A worker can stop after a step is saved and before its progress is, so the steps are read first.
  for (const [name, result] of Object.entries(await opts.store.load())) landed(name, result);

  /** What each step came back with in this run. It counts once it's saved. */
  const fresh = new Map<string, Json>();
  /** Why each step's last try gave no answer. */
  const refused = new Map<string, Refusal>();
  /** A step that runs one agent. A refusal is a failure, so the step is tried once more. */
  const step = <T>(
    name: string,
    run: (context: StepContext) => Promise<AgentRun<T>>,
  ): WorkflowStep => ({
    name,
    // The agent has its own time limit, and this one is only a backstop.
    timeoutMs: (agentOf(name).limits.minutes + 1) * 60_000,
    async run(context) {
      const done = await run(context);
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
      fresh.set(name, saved as unknown as Json);
      return saved as unknown as Json;
    },
  });
  const chief = <T>(given: Record<string, unknown>, output: z.ZodType<T>, signal: AbortSignal) => {
    const agent = architect(CHIEF);
    return runAgent({ agent, model: opts.modelFor(agent), signal, output, input: given });
  };
  const planOf = (results: StepContext["results"]) =>
    (results[PLAN] as unknown as Saved<Plan>).answer;

  const onEvent: Parameters<typeof runWorkflow>[0]["onEvent"] = async (event) => {
    const at = new Date().toISOString();
    if (event.kind === "started") {
      change(event.step, {
        status: "running",
        attempts: event.attempt,
        startedAt: at,
        finishedAt: null,
      });
    } else if (event.kind === "saved") {
      const result = fresh.get(event.step);
      if (result !== undefined) landed(event.step, result);
    } else {
      const problem = event.reason.slice(0, 4000) || "No reason given.";
      change(event.step, {
        problem,
        ...(event.kind === "failed" ? { status: "failed" as const, finishedAt: at } : {}),
      });
    }
    await tell();
  };

  if (pattern) {
    const fast = await runWorkflow({
      ...{ store: opts.store, signal: opts.signal, onEvent },
      steps: [
        step(FAST, ({ signal }) => {
          const agent = architect(FAST_AGENT);
          return reviewPart({
            ...{ agent, name: FAST_AGENT, design, rules, signal },
            focus: `This design says it follows the approved pattern "${pattern.name}" (${pattern.id}). Check that it really does, then every other rule. No other reviewer looks at it.`,
            model: opts.modelFor(agent),
          });
        }),
      ],
    });
    if (fast.status === "stopped") {
      await telling;
      return { status: "interrupted" };
    }
    const saved = fast.results[FAST] as unknown as Saved<Answer> | undefined;
    // Anything worse than advice, or no answer at all, and it gets the full review.
    if (saved && saved.answer.findings.every((each) => each.level === "low")) {
      await telling;
      const answers = [{ name: FAST_AGENT, agent: saved.agent, answer: saved.answer }];
      return {
        status: "drafted",
        briefs: [],
        tasks: [...tasks.values()],
        ...draftedFrom({
          ...{ answers, earlier, draftedBy: saved.agent, at: saved.at },
          join: joinOfOne(pattern, answers),
        }),
      };
    }
    full();
    await tell();
  }

  const outcome = await runWorkflow({
    ...{ store: opts.store, signal: opts.signal, onEvent },
    steps: [
      step(PLAN, async ({ signal }): Promise<AgentRun<Plan>> => {
        const run = await chief(planInput(design, rules), planSchema(rules), signal);
        return run.ok ? { ...run, answer: complete(run.answer, rules) } : run;
      }),
      {
        parallel: ARCHITECTS.map((name) =>
          step(name, ({ results, signal }) => {
            const plan = planOf(results).find((each) => each.agent === name);
            if (!plan) throw new Error(`There's no brief for the ${name}.`);
            briefs = briefsFrom(planOf(results), design);
            const agent = architect(name);
            return reviewPart({
              agent,
              name,
              design,
              rules: rulesFor(plan, rules),
              focus: plan.focus,
              systems: input.systems,
              model: opts.modelFor(agent),
              signal,
            });
          }),
        ),
      },
      step(JOIN, ({ results, signal }): Promise<AgentRun<Join>> => {
        const answers = answersIn(results);
        return chief(
          joinInput({
            design,
            rules,
            answers,
            earlier,
            claims,
            decisions: input.earlier?.decisions,
          }),
          joinSchema({ raised: raisedIn(answers), earlier }),
          signal,
        );
      }),
    ],
  });
  await telling;

  if (outcome.status === "stopped") return { status: "interrupted" };
  const saved = outcome.results;
  if (saved[PLAN]) briefs = briefsFrom(planOf(saved), design);
  if (outcome.status === "gap") {
    const gaps = outcome.gaps.map(({ step: name, reason }) => {
      const doing = WHAT[name];
      return `The ${agentWords(agentOf(name).name)} failed twice${doing ? ` while ${doing}` : ""}. ${reason}`;
    });
    const atLimit = outcome.gaps.some(({ step: name }) => {
      const refusal = refused.get(name);
      return refusal !== undefined && LIMITS.includes(refusal);
    });
    return { status: "stopped", gaps, atLimit, briefs, tasks: [...tasks.values()] };
  }
  const join = saved[JOIN] as unknown as Saved<Join>;
  return {
    status: "drafted",
    briefs,
    tasks: [...tasks.values()],
    ...draftedFrom({
      answers: answersIn(saved),
      join: join.answer,
      earlier,
      draftedBy: join.agent,
      at: join.at,
    }),
  };
}

/** One agent's answer needs no joining, so code writes what the lead would have. */
const joinOfOne = (pattern: Rule, answers: readonly PartAnswer[]): Join => ({
  summary: `This low-risk design says it follows the approved pattern "${pattern.name}" (${pattern.id}), so one AI reviewer checked it instead of four. It found nothing above advice.`,
  groups: raisedIn(answers).map(({ ref, title, where, why, fix }) => ({
    ...{ findings: [ref], title, where, why, fix },
    condition: null,
  })),
  disagreements: [],
  earlier: [],
});

/** The four answers as the steps saved them. */
const answersIn = (results: StepContext["results"]): PartAnswer[] =>
  ARCHITECTS.map((name) => {
    const saved = results[name] as unknown as Saved<Answer> | undefined;
    if (!saved) throw new Error(`The ${name}'s answer is missing.`);
    return { name, agent: saved.agent, answer: saved.answer };
  });

import {
  type Agent,
  type AgentRun,
  type Json,
  type LanguageModel,
  runAgent,
  runWorkflow,
  type StepContext,
  type StepStore,
  type WorkflowStep,
} from "@arch-desk/engine";
import type { Answer, Brief, Finding, NewFinding, Rule, Task } from "@arch-desk/schemas";
import type { z } from "zod";
import {
  complete,
  type EarlierFinding,
  handInSchema,
  type Join,
  joinSchema,
  type Plan,
  planSchema,
  type RaisedFinding,
  toAnswer,
} from "./answers.ts";
import { type Drafted, draftFrom } from "./draft.ts";
import {
  architect,
  type Architect,
  ARCHITECTS,
  CHIEF,
  partNames,
  partsFor,
  type ReviewedDesign,
  textFor,
} from "./team.ts";

// One review of one design, from the plan to the draft (docs/architects.md 2). Intake has already
// passed. The four steps in the middle run side by side, and each result is saved as it lands.

export interface ReviewInput {
  design: ReviewedDesign;
  rules: readonly Rule[];
  /** The version before's findings that were open or accepted, and what was decided. */
  earlier?: {
    findings: readonly Finding[];
    decisions: readonly string[];
    /** What the project team says it fixed, by finding id. A claim, so the design has to show it. */
    claims?: Readonly<Record<string, string>>;
  };
}

/** What one architect handed over, before the chief architect joins the four. */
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
  /** What each architect has handed over so far. */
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
  | { status: "stopped"; gaps: string[]; briefs: Brief[]; tasks: Task[] }
  /** The caller stopped it. */
  | { status: "interrupted" };

/** An answer with what it took to get it, as a step saves it. */
interface Saved<T> {
  answer: T;
  agent: string;
  model: string;
  at: string;
}

const PLAN = "plan";
const JOIN = "join";
const agentOf = (step: string) =>
  architect(step === PLAN || step === JOIN ? CHIEF : (step as Architect));
const WHAT: Record<string, string> = { [PLAN]: "planning the review", [JOIN]: "writing the draft" };

/** The rules as an agent reads them. */
export const ruleText = (rules: readonly Rule[]): string =>
  rules
    .map((rule) =>
      [
        `${rule.id}: ${rule.name} (${rule.type}, ${rule.strength}, owned by ${rule.owner})`,
        rule.text,
        `Why: ${rule.why}`,
        ...(rule.forProject ? [`For a project: ${rule.forProject}`] : []),
        `Passes: ${rule.passes}`,
        `Fails: ${rule.fails}`,
      ].join("\n"),
    )
    .join("\n\n");

/** One architect's review of its part. The scoring uses it too, so both run the same thing. */
export async function reviewPart(given: {
  agent: Agent;
  name: Architect;
  design: ReviewedDesign;
  rules: readonly Rule[];
  focus: string;
  model: LanguageModel;
  signal?: AbortSignal;
}): Promise<AgentRun<Answer>> {
  const { agent, name, design, rules, focus, model, signal } = given;
  const run = await runAgent({
    agent,
    model,
    signal,
    input: { brief: focus, ...partsFor(name, design), rules: ruleText(rules) },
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
  for (const step of [PLAN, ...ARCHITECTS, JOIN]) change(step, {});

  /** Notes what a saved step says about how far the review is. */
  const landed = (name: string, result: Json) => {
    const { answer, agent, at } = result as unknown as Saved<unknown>;
    change(name, { status: "done", finishedAt: at, problem: null });
    const own = ARCHITECTS.find((each) => each === name);
    if (!own) return;
    const { checked, findings } = answer as Answer;
    handed.set(own, { architect: own, agent, at, checked, findings });
  };
  // A worker can stop after a step is saved and before its progress is, so the steps are read first.
  for (const [name, result] of Object.entries(await opts.store.load())) landed(name, result);

  /** What each step came back with in this run. It counts once it's saved. */
  const fresh = new Map<string, Json>();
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
      if (!done.ok) throw new Error(done.problem);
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
  const chief = <T>(
    task: string,
    parts: { rules: string; findings?: unknown; past?: readonly string[] },
    output: z.ZodType<T>,
    signal: AbortSignal,
  ) => {
    const agent = architect(CHIEF);
    return runAgent({
      agent,
      model: opts.modelFor(agent),
      signal,
      output,
      input: {
        task,
        design: design.text,
        rules: parts.rules,
        findings: parts.findings ?? "None yet.",
        "past-decisions": parts.past?.length ? parts.past.join("\n\n") : "None.",
      },
    });
  };
  const planOf = (results: StepContext["results"]) =>
    (results[PLAN] as unknown as Saved<Plan>).answer;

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
    },
    steps: [
      step(PLAN, async ({ signal }): Promise<AgentRun<Plan>> => {
        const run = await chief(
          "Plan the review.",
          { rules: ruleText(rules) },
          planSchema(rules),
          signal,
        );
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
              rules: rules.filter((rule) => plan.rules.includes(rule.id)),
              focus: plan.focus,
              model: opts.modelFor(agent),
              signal,
            });
          }),
        ),
      },
      step(JOIN, ({ results, signal }): Promise<AgentRun<Join>> => {
        const { raised, answers } = joined(results);
        const named = new Set([...raised, ...earlier].map((each) => each.rule));
        return chief(
          "Write the decision record.",
          {
            rules: ruleText(rules.filter((rule) => named.has(rule.id))) || "None were broken.",
            findings: {
              raised,
              checked: answers.map(({ name, answer }) => ({
                architect: name,
                said: answer.checked,
              })),
              earlier: earlier.map(
                ({ id, title, rule, where, level, why, fix }): EarlierFinding => ({
                  id,
                  title,
                  rule,
                  where,
                  level,
                  why,
                  fix,
                  ...(claims[id] ? { projectTeamSaysItFixedThis: claims[id] } : {}),
                }),
              ),
            },
            past: input.earlier?.decisions,
          },
          joinSchema({ raised, earlier }),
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
      return `The ${agentOf(name).name.replace("-", " ")} failed twice${doing ? ` while ${doing}` : ""}. ${reason}`;
    });
    return { status: "stopped", gaps, briefs, tasks: [...tasks.values()] };
  }
  const { raised, answers } = joined(saved);
  const join = saved[JOIN] as unknown as Saved<Join>;
  return {
    status: "drafted",
    briefs,
    tasks: [...tasks.values()],
    ...draftFrom({
      join: join.answer,
      raised,
      earlier,
      tradeOffs: answers.flatMap(({ answer }) => answer.tradeOffs),
      draftedBy: join.agent,
      at: join.at,
    }),
  };
}

const briefsFrom = (plan: Plan, design: ReviewedDesign): Brief[] =>
  plan.map(({ agent, rules, focus }) => ({
    agent: architect(agent).ref,
    design: { id: design.id, version: design.version },
    parts: partNames(agent),
    rules,
    focus,
  }));

/** The four answers, with every finding named so the draft can point at it. */
function joined(results: StepContext["results"]) {
  const answers = ARCHITECTS.map((name) => {
    const saved = results[name] as unknown as Saved<Answer> | undefined;
    if (!saved) throw new Error(`The ${name}'s answer is missing.`);
    return { name, ...saved };
  });
  const raised = answers.flatMap(({ name, agent, answer }) =>
    answer.findings.map((finding, i): RaisedFinding => ({
      ref: `${name}/${String(i + 1)}`,
      by: agent,
      ...finding,
    })),
  );
  return { answers, raised };
}

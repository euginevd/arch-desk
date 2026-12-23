import { type Agent, type LanguageModel, metered } from "@arch-desk/engine";
import { planPortfolio } from "@arch-desk/portfolio";
import type { Task } from "@arch-desk/schemas";
import { usedSince } from "./budget.ts";
import { hasFeature } from "./catalogue.ts";
import type { JobHandler } from "./loop.ts";
import { planInput, portfolio } from "./portfolio.ts";

// Makes a portfolio plan as a job: the five planners' workflow, with each one's progress saved as it
// happens, and the draft saved in the same transaction that ends the job.

/** What one plan may use. Each planner has its own limits as well, in its agent.yaml. */
export const PLAN_LIMITS = { tokens: 1_500_000, minutes: 30 };

export interface PortfolioPlanOptions {
  modelFor: (agent: Agent) => LanguageModel;
  /** Default: PLAN_LIMITS. */
  limits?: { tokens: number; minutes: number };
}

const OFF = "Portfolio Team is switched off, so the plan stopped.";

export function portfolioPlan(opts: PortfolioPlanOptions): JobHandler {
  const limits = opts.limits ?? PLAN_LIMITS;
  return {
    async run(job, context) {
      const store = portfolio(context.db);
      const plan = await store.plan(job.orgId, job.ref);
      if (!plan) throw new Error(`Plan ${job.ref} isn't there`);
      const stop = (gaps: string[], tasks: Task[], trouble?: "limit" | "failed") =>
        context.finish({ status: "stopped", error: gaps.join(" "), trouble }, (tx) =>
          portfolio(tx).progress(plan.id, { status: "stopped", tasks, gaps }),
        );
      // It can sit in the queue while someone switches the team off.
      if (!(await hasFeature(context.db, job.orgId, "portfolio-team"))) {
        await stop([OFF], plan.tasks);
        return;
      }
      const input = await planInput(context.db, plan);
      await store.progress(plan.id, { status: "running", gaps: [] });

      // What it used before a crash counts. Telling it to carry on starts the count again.
      let used = await usedSince(context.db, job, job.startedAt);
      const limit = new AbortController();
      const reached = (what: string) => {
        limit.abort(new Error(`The plan ${what}, so it stopped.`));
      };
      const timer = setTimeout(() => {
        reached(`took longer than its ${String(limits.minutes)} minutes`);
      }, limits.minutes * 60_000);
      let tasksNow = plan.tasks;
      const outcome = await planPortfolio(input, {
        modelFor: (agent) =>
          metered(context.meter(opts.modelFor(agent), agent.name), (call) => {
            used += call.input + call.output;
            if (used > limits.tokens) {
              reached(`used more than its ${limits.tokens.toLocaleString("en-AU")} tokens`);
            }
          }),
        store: context.store,
        signal: AbortSignal.any([context.signal, limit.signal]),
        tasks: plan.tasks,
        onProgress(tasks) {
          tasksNow = tasks;
          return store.progress(plan.id, { tasks });
        },
      }).finally(() => {
        clearTimeout(timer);
      });

      if (outcome.status === "interrupted") {
        context.signal.throwIfAborted();
        if (!limit.signal.aborted) throw new Error("The plan was interrupted");
        const { message } = limit.signal.reason as Error;
        const finishedAt = new Date().toISOString();
        // Whoever was working didn't finish. What the others handed over is kept.
        const tasks = tasksNow.map((task) =>
          task.status === "running"
            ? { ...task, status: "failed" as const, finishedAt, problem: message }
            : task,
        );
        await stop([message], tasks, "limit");
      } else if (outcome.status === "stopped") {
        await stop(outcome.gaps, outcome.tasks, outcome.atLimit ? "limit" : "failed");
      } else {
        await context.finish({ status: "done" }, (tx) =>
          portfolio(tx).draft(job.orgId, plan.id, outcome.draft, outcome.tasks),
        );
      }
    },
    async failed(tx, job, reason) {
      await portfolio(tx).progress(job.ref, { status: "stopped", gaps: [reason] });
    },
  };
}

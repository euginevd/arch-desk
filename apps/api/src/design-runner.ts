import { type ReviewedDesign, reviewDesign, type Score, SCORES } from "@arch-desk/architecture";
import type { Agent, LanguageModel, ModelChoice } from "@arch-desk/engine";
import type { Db } from "./db.ts";
import { designs } from "./designs.ts";
import type { JobHandler } from "./loop.ts";
import { modelChoice } from "./model-choice.ts";
import { modelTests } from "./model-tests.ts";
import { rules } from "./rules.ts";

// Runs a design's review as a job: the Architecture Team's workflow, with each agent's progress
// saved as it happens and the draft saved in the same transaction that ends the job.

export interface DesignReviewOptions {
  /** Each agent's model, given what the organisation picked and every score on record. */
  modelsFor: (choice: ModelChoice, scores: readonly Score[]) => (agent: Agent) => LanguageModel;
}

const unique = (items: string[]) => [...new Set(items)];

export function designReview(opts: DesignReviewOptions): JobHandler {
  return {
    async run(job, context) {
      const store = designs(context.db);
      const review = await store.review(job.orgId, job.ref);
      if (!review) throw new Error(`Review ${job.ref} isn't there`);
      const [at, ruleSet, earlier, choice, scores] = await Promise.all([
        store.version(job.orgId, review.designId, review.version),
        rules(context.db).version(job.orgId, review.rules.version ?? 0),
        store.before(job.orgId, review.designId, review.version),
        modelChoice(context.db, job.orgId),
        modelTests(context.db).scores(job.orgId),
      ]);
      const { summary, diagram, data, systems } = at?.parts ?? {};
      if (!at || !ruleSet || !summary || !diagram || !data || !systems) {
        throw new Error(`Review ${job.ref} has lost its design or its rules`);
      }
      const design: ReviewedDesign = {
        id: at.design.id,
        name: at.design.name,
        version: at.version,
        parts: { summary, diagram, data, systems },
        text: at.text,
      };
      await store.progress(review.id, { status: "running", gaps: [] });
      const modelFor = opts.modelsFor(choice, [...SCORES, ...scores]);
      const outcome = await reviewDesign(
        { design, rules: ruleSet.rules, earlier },
        {
          modelFor: (agent) => context.meter(modelFor(agent), agent.name),
          store: context.store,
          signal: context.signal,
          tasks: review.tasks,
          onProgress: (now) => store.progress(review.id, now),
        },
      );
      if (outcome.status === "interrupted") {
        context.signal.throwIfAborted();
        throw new Error("The review was interrupted");
      }
      const { briefs, tasks } = outcome;
      if (outcome.status === "stopped") {
        const { gaps } = outcome;
        await context.finish({ status: "stopped", error: gaps.join(" ") }, (tx) =>
          designs(tx).progress(review.id, { status: "stopped", briefs, tasks, gaps }),
        );
        return;
      }
      await context.finish({ status: "done" }, async (tx) => {
        await designs(tx).progress(review.id, { briefs, tasks });
        await designs(tx).draft(review, outcome.findings, {
          ...outcome.draft,
          agents: unique(tasks.map((task) => task.agent)),
          models: unique(tasks.map((task) => task.model)),
        });
      });
    },
    async failed(tx: Db, job, reason) {
      await designs(tx).progress(job.ref, { status: "stopped", gaps: [reason] });
    },
  };
}

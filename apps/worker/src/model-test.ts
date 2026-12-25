import type { JobHandler } from "@arch-desk/api/loop";
import { hasFeature } from "@arch-desk/api/features";
import { modelTests } from "@arch-desk/api/model-tests";
import type { Json, LanguageModel } from "@arch-desk/engine";
import {
  FINAL_RUNS,
  loadDesigns,
  loadEvalRules,
  PlanStopped,
  reviewsIn,
  type TestDesign,
  testTeam,
  Unfinished,
} from "@arch-desk/evals";

// "Test this model": scores the five AI reviewers on one model, over every test design, and saves
// the scores. It's the same test as npm run evals:score -- --final.

export interface ModelTestOptions {
  /** Reaches a model on the list. It isn't tested yet, so its scores aren't asked about. */
  reach: (model: string) => LanguageModel;
  /** The same on the owner's own Claude plan, when a demo has that turned on. */
  plan?: (model: string, onStopped: (why: PlanStopped) => void) => LanguageModel;
  /** Default: every design, the held-back ones too. */
  designs?: readonly TestDesign[];
  /** Reviews at once, inside this one job. */
  atOnce?: number;
}

export function modelTest(opts: ModelTestOptions): JobHandler {
  return {
    async run(job, context) {
      const tests = modelTests(context.db);
      const test = await tests.get(job.orgId, job.ref);
      if (!test) throw new Error(`Test ${job.ref} isn't there`);
      const designs = opts.designs ?? loadDesigns({ heldBack: "include" });
      const { rules, problems } = await loadEvalRules();
      if (problems.length) throw new Error(problems.join("\n"));

      const total = reviewsIn(designs, FINAL_RUNS);
      let done = 0;
      await tests.progress(test.id, done, total);
      // What was answered before a stop or a crash, by review and step. An answer from another
      // version of an agent, a rule or a design has another key, so it's never used again.
      const saved = await context.store.load();
      const onPlan = await hasFeature(context.db, job.orgId, "tests-on-plan");
      // Once the plan can't take any more, no other review starts.
      const over = new AbortController();
      try {
        const { scores } = await testTeam({
          designs,
          rules,
          runs: FINAL_RUNS,
          model: test.model,
          ...(onPlan && { via: "plan" as const }),
          // Each call on a plan is a program of its own, so there are fewer at once.
          atOnce: opts.atOnce ?? (onPlan ? 2 : 4),
          signal: AbortSignal.any([context.signal, over.signal]),
          modelFor(agent) {
            if (!onPlan) return context.meter(opts.reach(test.model), agent.name);
            if (!opts.plan) throw new PlanStopped("There's no Claude plan connected here.");
            // Not metered: the plan pays, and not this budget.
            return opts.plan(test.model, (why) => {
              over.abort(why);
            });
          },
          answers: (key) => ({
            load: () =>
              Promise.resolve(
                Object.fromEntries(
                  Object.entries(saved).flatMap(([name, result]): [string, Json][] =>
                    name.startsWith(`${key}/`) ? [[name.slice(key.length + 1), result]] : [],
                  ),
                ),
              ),
            save: (step, result, attempts) =>
              context.store.save(`${key}/${step}`, result, attempts),
          }),
          onDone: (_name, problem) =>
            problem ? undefined : tests.progress(test.id, ++done, total),
        });
        await context.finish({ status: "done" }, (tx) =>
          modelTests(tx).save(job.orgId, test.id, scores),
        );
      } catch (error) {
        if (error instanceof PlanStopped) {
          await context.finish({
            status: "failed",
            error: `${error.message} What finished is kept, so run it again to carry on.`,
          });
          return;
        }
        if (!(error instanceof Unfinished)) throw error;
        // It counts them and gives one reason. It never names a held-back design.
        const count = String(error.reasons.length);
        await context.finish({
          status: "failed",
          error: `${count} of ${String(total)} reviews didn't finish, so there's no score. Test it again to run only those. The first said: ${(error.reasons[0] ?? "").slice(0, 500)}`,
        });
      }
    },
  };
}

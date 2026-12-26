import {
  type Agent,
  type LanguageModel,
  metered,
  type ModelChoice,
  type WorkFile,
} from "@arch-desk/engine";
import { isPdf, readAnyFile } from "@arch-desk/checks";
import {
  othersThan,
  type ReviewedDesign,
  reviewDesign,
  type Score,
  SCORES,
} from "@arch-desk/architecture";
import type { Task } from "@arch-desk/schemas";
import { usedSince } from "./budget.ts";
import type { Db } from "./db.ts";
import { designs } from "./designs.ts";
import type { JobHandler } from "./loop.ts";
import type { FileStore } from "./files.ts";
import { modelChoice } from "./model-choice.ts";
import { modelTests } from "./model-tests.ts";
import { hasFeature } from "./features.ts";
import { inventory } from "./inventory.ts";
import { rules } from "./rules.ts";

// Runs a design's review as a job: the Architecture Team's workflow, with each agent's progress
// saved as it happens and the draft saved in the same transaction that ends the job.

/** What one design's review may use. Each agent has its own limits as well, in its agent.yaml. */
export interface ReviewLimits {
  /** Input plus output tokens, for all five AI reviewers together. */
  tokens: number;
  /** How long an engine may work on it. Time in the queue doesn't count. */
  minutes: number;
}

/**
 * Enough for a full team of five on a long design. The accuracy tests use about 70,000 tokens a
 * review, and a draft is due in 30 minutes (docs/architecture.md 8, NFR-01).
 */
export const REVIEW_LIMITS: ReviewLimits = { tokens: 1_500_000, minutes: 30 };

export interface DesignReviewOptions {
  /** Default: REVIEW_LIMITS. */
  limits?: ReviewLimits;
  /** Where the uploaded files are. Without it, only a design's words are read. */
  files?: FileStore;
  /** Each agent's model, given what the organisation picked and every score on record. */
  modelsFor: (choice: ModelChoice, scores: readonly Score[]) => (agent: Agent) => LanguageModel;
}

/**
 * What a PDF may be to go to the reviewers whole. A page costs about 3,000 tokens each time an
 * agent answers, and each agent has a limit on its tokens.
 */
export const PDF_LIMITS = { pages: 20, bytes: 10_000_000 };
const WORDS_ONLY = "The AI reviewers read this design's words, but not the pictures in its PDF.";

/** The PDFs a version came in, or why the reviewers only get its words. */
async function pdfsOf(
  files: FileStore | undefined,
  orgId: string,
  sent: readonly { name: string; sha256: string; bytes: number }[],
): Promise<{ pdfs: WorkFile[]; note: string | null }> {
  const own = sent.filter((each) => isPdf(each.name));
  const without = (why: string) => ({ pdfs: [], note: `${WORDS_ONLY} ${why}` });
  if (!own.length) return { pdfs: [], note: null };
  const tooLong = `It's longer than the ${String(PDF_LIMITS.pages)} pages they can be shown.`;
  if (own.reduce((all, each) => all + each.bytes, 0) > PDF_LIMITS.bytes) {
    return without("The file is too big to show them.");
  }
  try {
    if (!files) return without("This engine can't open uploaded files.");
    const pdfs: WorkFile[] = [];
    let pages = 0;
    for (const { name, sha256 } of own) {
      const bytes = await files.get(orgId, sha256);
      pages += (await readAnyFile(name, bytes)).pages ?? 0;
      pdfs.push({ name, bytes });
    }
    return pages > PDF_LIMITS.pages ? without(tooLong) : { pdfs, note: null };
  } catch {
    // Its words are in the database, so the review can still go ahead.
    return without("The file couldn't be opened.");
  }
}

const unique = (items: string[]) => [...new Set(items)];

export function designReview(opts: DesignReviewOptions): JobHandler {
  const limits = opts.limits ?? REVIEW_LIMITS;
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
      const { pdfs, note } = await pdfsOf(
        opts.files,
        job.orgId,
        await store.files(review.designId, review.version),
      );
      const design: ReviewedDesign = {
        id: at.design.id,
        name: at.design.name,
        version: at.version,
        parts: { summary, diagram, data, systems },
        text: at.text,
        pdfs,
      };
      await store.progress(review.id, { status: "running", gaps: [], pdfNote: note });
      // Only with Portfolio Team on. Off, the agent gets exactly what it was scored on.
      const version = review.rules.version ?? 0;
      const known = (await hasFeature(context.db, job.orgId, "portfolio-team"))
        ? othersThan(design.id, (await inventory(context.db).load(job.orgId, version)).systems)
        : [];
      const modelFor = opts.modelsFor(choice, [...SCORES, ...scores]);
      // What it used before a crash counts. Telling it to carry on starts the count again.
      let used = await usedSince(context.db, job, job.startedAt);
      const limit = new AbortController();
      const reached = (what: string) => {
        limit.abort(new Error(`The review ${what}, so it stopped.`));
      };
      const count = (call: { input: number; output: number }) => {
        used += call.input + call.output;
        if (used > limits.tokens) {
          reached(`used more than its ${limits.tokens.toLocaleString("en-AU")} tokens`);
        }
      };
      const timer = setTimeout(() => {
        reached(`took longer than its ${String(limits.minutes)} minutes`);
      }, limits.minutes * 60_000);
      let tasksNow: Task[] = review.tasks;
      const outcome = await reviewDesign(
        { design, rules: ruleSet.rules, earlier, systems: known, follows: at.follows },
        {
          modelFor: (agent) => metered(context.meter(modelFor(agent), agent.name), count),
          store: context.store,
          signal: AbortSignal.any([context.signal, limit.signal]),
          tasks: review.tasks,
          onProgress(now) {
            tasksNow = now.tasks;
            return store.progress(review.id, now);
          },
        },
      ).finally(() => {
        clearTimeout(timer);
      });
      if (outcome.status === "interrupted") {
        context.signal.throwIfAborted();
        if (limit.signal.aborted) {
          const { message } = limit.signal.reason as Error;
          const finishedAt = new Date().toISOString();
          // Whoever was working didn't finish. What the others handed over is kept.
          const tasks = tasksNow.map((task) =>
            task.status === "running"
              ? { ...task, status: "failed" as const, finishedAt, problem: message }
              : task,
          );
          await context.finish({ status: "stopped", error: message, trouble: "limit" }, (tx) =>
            designs(tx).progress(review.id, { status: "stopped", tasks, gaps: [message] }),
          );
          return;
        }
        throw new Error("The review was interrupted");
      }
      const { briefs, tasks } = outcome;
      if (outcome.status === "stopped") {
        const { gaps, atLimit } = outcome;
        const trouble = atLimit ? "limit" : "failed";
        await context.finish({ status: "stopped", error: gaps.join(" "), trouble }, (tx) =>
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
          ...(known.length && { systems: { version, count: known.length } }),
        });
      });
    },
    async failed(tx: Db, job, reason) {
      await designs(tx).progress(job.ref, { status: "stopped", gaps: [reason] });
    },
  };
}

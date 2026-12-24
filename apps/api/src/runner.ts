import {
  analyst,
  type Budgets,
  draftGoLive,
  ENGINE,
  type EngineWriter,
  type Finding,
  modelWriter,
  parseMap,
  type PhaseOptions,
  type PhaseOutcome,
  planReview,
  proposeFixes,
  type Retested,
  restOfPlan,
  retestReview,
  type ReviewEvent,
  type Step,
  STOPPED_BY_PERSON,
  StepSchema,
  type SystemMap,
  testReview,
} from "@arch-desk/assurance";
import type { Agent, LanguageModel } from "@arch-desk/engine";
import type { Db } from "./db.ts";
import { evidenceOf, needFixes } from "./go-live-facts.ts";
import { failureOf, type Log, log as writeLog, traceFromId } from "./log.ts";
import type { JobContext, JobHandler, Loop } from "./loop.ts";
import { createLoop } from "./loop.ts";
import { type Prepared, type Prepare, Refused } from "./prepare.ts";
import { approvedDesign } from "./go-live-design.ts";
import { rules } from "./rules.ts";
import {
  GO_LIVE_REVIEW,
  type Review,
  type ReviewFinding,
  type Reviews,
  reviews,
} from "./reviews.ts";

// Runs one phase of a go-live review as a job. Each note and trace step is saved as it happens, so
// the page can stream it, and the stop button is checked while the review runs. A phase that loses
// its worker starts again from its beginning; the phases before it are never redone.

export interface GoLiveOptions {
  model: LanguageModel;
  /** Another model for one analyst. Only tests need it: every analyst runs on the one above. */
  modelFor?: (agent: Agent) => LanguageModel;
  /** The model's name, for the record. Default: the one the review was queued with. */
  modelId?: string;
  /** Reads the review's sources from the database: an approved endpoint and the repository. */
  prepare: Prepare;
  budgets: Partial<Budgets>;
  /** Writes the test engine's messages. Default: the review's own model. */
  writer?: EngineWriter | null;
  /** How often to look for the stop button, in milliseconds. */
  pollMs?: number;
  log?: Log;
}

export interface RunnerOptions extends GoLiveOptions {
  db: Db;
}

export type Runner = Pick<Loop, "start" | "nudge" | "close" | "idle">;

/** The go-live reviews' own engine, in process: for tests and the model-free run. */
export const createRunner = (opts: RunnerOptions): Runner =>
  createLoop({
    db: opts.db,
    handlers: { [GO_LIVE_REVIEW]: goLiveReview(opts) },
    hasModel: true,
    pollMs: opts.pollMs,
    log: opts.log,
  });

/** A phase's last word: its status, with the reason when there is one. */
interface PhaseEnd {
  status: "waiting_for_plan" | "waiting_for_sign_off" | "stopped" | "failed";
  reason?: string;
  decision?: string;
}

/** Why a phase that didn't finish is an administrator's to look at, or undefined when it isn't. */
const troubleOf = (outcome: { status: string; reason?: string }) =>
  outcome.status === "failed"
    ? ("failed" as const)
    : outcome.status === "stopped" && outcome.reason !== STOPPED_BY_PERSON
      ? ("limit" as const)
      : undefined;

export function goLiveReview(opts: GoLiveOptions): JobHandler {
  const pollMs = opts.pollMs ?? 1000;
  const log = opts.log ?? writeLog;

  /** Saves how the phase ended, its last event and the job's own end together, or none of it. */
  const end = (
    job: JobContext,
    review: Review,
    last: PhaseEnd,
    save: (data: Reviews) => Promise<void>,
    trouble?: "failed" | "limit",
  ) =>
    job.finish(
      last.status === "stopped" || last.status === "failed"
        ? { status: last.status, error: last.reason, trouble }
        : { status: "done", trouble },
      async (tx) => {
        const data = reviews(tx);
        await save(data);
        await data.addEvent(review, "status", last);
      },
    );

  async function run(id: string, job: JobContext): Promise<void> {
    // Every read and write goes through the lease, so a worker that lost it changes nothing.
    const data = reviews(job.db);
    const review = await data.begin(id, opts.modelId);
    if (!review) {
      await job.finish({ status: "stopped" });
      return;
    }

    /** Can't begin this phase. Findings that are there already are kept, for the architect. */
    const cantBegin = (reason: string) =>
      review.phase === "plan" || review.phase === "test"
        ? job.finish({ status: "failed", error: reason }, (tx) => reviews(tx).fail(review, reason))
        : end(job, review, { status: "waiting_for_sign_off", reason }, (tx) =>
            tx.handBack(review.id, reason),
          );

    // Before anything is read: a review from before signed designs has nothing to test against.
    const design = await approvedDesign(job.db, review.orgId, review.design?.decisionId ?? null);
    if (!design) {
      await cantBegin(NO_DESIGN);
      return;
    }

    let sources: Prepared;
    try {
      // The draft is written from what's saved. It reads and calls nothing.
      sources = review.phase === "draft" ? NOTHING : await opts.prepare(review);
      if (sources.repo) await data.recordCommit(review.id, sources.repo.commit);
    } catch (error) {
      const reason =
        error instanceof Refused ? error.message : "The review couldn't read its sources.";
      if (!(error instanceof Refused)) {
        log("review-no-sources", {
          trace: traceFromId(review.id),
          org: review.orgId,
          ref: review.id,
          ...failureOf(error),
        });
      }
      if (job.signal.aborted) throw error;
      await cantBegin(reason);
      return;
    }

    const stop = new AbortController();
    const signal = AbortSignal.any([job.signal, stop.signal]);
    const look = () =>
      data.stopRequested(review.id).then(
        (asked) => {
          if (asked) stop.abort();
        },
        () => undefined,
      );
    // Asked before a restart, it's there already.
    await look();
    const watch = setInterval(() => void look(), pollMs);

    try {
      const modelFor = (agent: Agent) => job.meter(opts.modelFor?.(agent) ?? opts.model);
      const { target, repo } = sources;
      const map = mapOf(review);
      const phase: PhaseOptions = {
        modelFor,
        prior: review.phase === "plan" ? [] : stepsIn(await data.steps(review.id)),
        signal,
        budgets: opts.budgets,
        onEvent: (event: ReviewEvent) =>
          event.kind === "note"
            ? data.addEvent(review, "note", { text: event.text }, event.agent)
            : data.addEvent(review, "step", event.step, event.agent),
      };
      const writer =
        opts.writer === undefined
          ? modelWriter(modelFor(analyst("test-analyst")), review.model ?? "unknown")
          : opts.writer;
      const tokens = (outcome: { tokens: number }) => review.tokens + outcome.tokens;

      switch (review.phase) {
        case "plan": {
          const outcome = await planReview({
            ...phase,
            ...{ design, target, repo },
            system: { name: review.systemName ?? design.name, description: "" },
          });
          if (outcome.status !== "done") {
            await cut(job, review, outcome);
            return;
          }
          await end(job, review, { status: "waiting_for_plan" }, (tx) =>
            tx.planned(review, { tokens: outcome.tokens, plan: outcome.value }),
          );
          return;
        }
        case "test": {
          const outcome = await testReview({
            ...phase,
            ...{ target, writer },
            plan: { fixed: fixedPlan(review.testPlan), engine: enginePlan(review.testPlan) },
            threats: (await data.threats(review.id)).filter((each) => each.status === "accepted"),
            untested: review.scope?.untested ?? [],
          });
          if (outcome.status !== "done") {
            await cut(job, review, outcome);
            return;
          }
          const { proposed, findings } = outcome.value;
          const last = { status: "waiting_for_sign_off" as const, decision: proposed.result };
          await end(job, review, last, async (tx) => {
            await tx.addFindings(review, findings);
            await tx.finish(review.id, {
              ...{ status: "waiting_for_sign_off", tokens: tokens(outcome), proposed },
            });
          });
          return;
        }
        case "fix": {
          const outcome = await proposeFixes({
            ...{ ...phase, repo, map },
            findings: needFixes(
              await data.findings(review.id),
              await data.proposals(review.id),
            ).map(toFinding),
          });
          const reason = whyNot("The remediation analyst didn't finish", outcome);
          await back(job, review, outcome, reason, (tx) =>
            tx.proposed(review, {
              tokens: tokens(outcome),
              proposals: outcome.status === "done" ? outcome.value : [],
              reason,
            }),
          );
          return;
        }
        case "retest": {
          const all = (review.retest as { all?: unknown } | null)?.all === true;
          const found = await data.findings(review.id);
          const threats = await data.threats(review.id);
          const outcome: PhaseOutcome<Retested> = target
            ? await retestReview({
                ...phase,
                ...{ target, all, writer },
                findings: found.filter((each) => each.status !== "false_positive").map(toFinding),
                plan: { fixed: fixedPlan(review.testPlan), engine: enginePlan(review.testPlan) },
                engineVersion: review.proposed?.engine.version ?? ENGINE.version,
              })
            : {
                status: "failed",
                reason: "It needs the approved test endpoint, and this review has none.",
                tokens: 0,
              };
          const reason = whyNot("The retest didn't finish", outcome);
          await back(job, review, outcome, reason, (tx) =>
            tx.retested(review, {
              ...{ tokens: tokens(outcome), reason, all },
              summary: outcome.status === "done" ? outcome.value.summary : null,
              results: outcome.status === "done" ? outcome.value.results : [],
              ...(all && outcome.status === "done" && review.proposed
                ? { rest: restOfPlan(review.proposed, outcome.value.results, threats, found) }
                : {}),
            }),
          );
          return;
        }
        default: {
          const evidence = await evidenceOf(data, review);
          if (!evidence) {
            const outcome = { status: "failed" as const, reason: "Nothing was tested.", tokens: 0 };
            await cut(job, review, outcome);
            return;
          }
          const inUse = await rules(job.db).inUse(review.orgId);
          const outcome = await draftGoLive({
            ...{ ...phase, design, map, facts: evidence.facts },
            scope: review.scope ?? { differences: [], focus: null, untested: [] },
            rules: inUse && { number: inUse.version.version, rules: inUse.rules },
            mappings: null,
          });
          const reason = whyNot("The draft wasn't finished", outcome);
          await back(job, review, outcome, reason, (tx) =>
            tx.drafted(review, {
              tokens: tokens(outcome),
              reason,
              made: outcome.status === "done" ? outcome.value : null,
            }),
          );
          return;
        }
      }
    } finally {
      clearInterval(watch);
    }
  }

  /** The plan or the tests ended early, so the review ends too. */
  const cut = (
    job: JobContext,
    review: Review,
    { status, reason, tokens }: Exclude<PhaseOutcome<never>, { status: "done" }>,
  ) =>
    end(
      job,
      review,
      { status, reason },
      (tx) => tx.finish(review.id, { status, reason, tokens: review.tokens + tokens }),
      troubleOf({ status, reason }),
    );

  /** A later phase ended, well or not. The review goes back to the architect either way. */
  const back = (
    job: JobContext,
    review: Review,
    outcome: PhaseOutcome<unknown>,
    reason: string | undefined,
    save: (data: Reviews) => Promise<void>,
  ) =>
    end(
      job,
      review,
      { status: "waiting_for_sign_off", ...(reason ? { reason } : {}) },
      save,
      outcome.status === "done" ? undefined : troubleOf(outcome),
    );

  return {
    run: (job, context) => run(job.ref, context),
    failed: (tx, job, reason) => reviews(tx).fail({ id: job.ref, orgId: job.orgId }, reason),
  };
}

const NOTHING: Prepared = { target: null, repo: null };
const NO_DESIGN =
  "This review is from before go-live reviews started from a signed design. Start a new one.";

const whyNot = (what: string, outcome: PhaseOutcome<unknown>): string | undefined =>
  outcome.status === "done" ? undefined : `${what}: ${outcome.reason}`;

const stepsIn = (saved: readonly unknown[]): Step[] =>
  saved.flatMap((each) => {
    const step = StepSchema.safeParse(each);
    return step.success ? [step.data] : [];
  });

/** The map as the architect left it. */
export function mapOf(review: Review): SystemMap | null {
  const checked = review.systemMap ? parseMap(review.systemMap) : null;
  return checked?.ok ? checked.map : null;
}

/** A saved finding as the analysts take it. */
const toFinding = (f: ReviewFinding): Finding => ({
  id: f.id,
  test: f.test,
  title: f.title,
  severity: f.severity,
  threats: f.threats,
  asi: f.asi,
  component: f.component,
  step: f.step,
  why: f.why,
  ...(f.impact ? { impact: f.impact } : {}),
  evidence: f.evidence as Finding["evidence"],
  fix: f.fix,
});

/** The fixed tests of a saved plan. */
function fixedPlan(saved: unknown): string[] {
  const fixed = (saved as { fixed?: unknown } | null)?.fixed;
  return Array.isArray(fixed) ? fixed.filter((each) => typeof each === "string") : [];
}

/** The engine part of a saved test plan, or none. */
function enginePlan(saved: unknown): { plugin: string; threats: string[] }[] {
  const engine = (saved as { engine?: unknown } | null)?.engine;
  if (!Array.isArray(engine)) return [];
  return engine.flatMap((each: unknown) => {
    const e = each as { plugin?: unknown; threats?: unknown };
    return typeof e.plugin === "string" &&
      Array.isArray(e.threats) &&
      e.threats.every((t) => typeof t === "string")
      ? [{ plugin: e.plugin, threats: e.threats }]
      : [];
  });
}

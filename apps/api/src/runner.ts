import {
  type Budgets,
  ENGINE,
  type EngineWriter,
  type Finding,
  findingsFrom,
  modelWriter,
  parseMap,
  runControlMapping,
  runRetest,
  runReview,
  type Step,
  StepSchema,
} from "@arch-desk/assurance";
import type { LanguageModel } from "@arch-desk/engine";
import type { Db } from "./db.ts";
import { failureOf, type Log, log as writeLog, traceFromId } from "./log.ts";
import type { JobContext, JobHandler, Loop } from "./loop.ts";
import { createLoop } from "./loop.ts";
import { type Prepared, type Prepare, Refused } from "./prepare.ts";
import {
  GO_LIVE_REVIEW,
  type Review,
  type ReviewFinding,
  type Reviews,
  reviews,
} from "./reviews.ts";

// Runs one phase of a go-live review as a job. Each note and trace step is saved as it happens, so
// the desk can stream it, and the stop button is checked while the review runs. A phase that loses
// its worker starts again from its beginning; the phases before it are never redone.

export interface GoLiveOptions {
  model: LanguageModel;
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

/** The reason when a person stopped it. Every other stop is a limit. */
const STOPPED_BY_PERSON = "Stopped from the desk.";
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
    const model = job.meter(opts.model);
    const review = await data.begin(id, opts.modelId);
    if (!review) {
      await job.finish({ status: "stopped" });
      return;
    }

    let sources: Prepared;
    try {
      sources = await opts.prepare(review);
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
      await job.finish({ status: "failed", error: reason }, (tx) =>
        reviews(tx).fail(review, reason),
      );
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
      // A test phase carries on from the plan: its steps and the map as the architect left it.
      const prior =
        review.phase !== "plan"
          ? {
              steps: (await data.steps(review.id)).flatMap((each): Step[] => {
                const step = StepSchema.safeParse(each);
                return step.success ? [step.data] : [];
              }),
              map: (() => {
                const checked = review.systemMap ? parseMap(review.systemMap) : null;
                return checked?.ok ? checked.map : null;
              })(),
            }
          : undefined;
      // The test plan's engine plugins, each tagged with its threats' OWASP risks.
      const plan = enginePlan(review.testPlan);
      const engine =
        review.phase === "test" && plan.length
          ? {
              plan,
              asi: Object.fromEntries((await data.threats(review.id)).map((t) => [t.id, t.asi])),
              writer:
                opts.writer === undefined
                  ? modelWriter(model, review.model ?? "unknown")
                  : opts.writer,
            }
          : undefined;
      if (review.phase === "controls") {
        await mapControls(job, model, review, prior?.steps ?? [], signal);
        return;
      }
      if (review.phase === "retest") {
        await retest(job, model, review, sources, prior?.steps ?? [], signal);
        return;
      }
      // The fix phase: the findings the architect confirmed.
      const fix =
        review.phase === "fix"
          ? {
              findings: (await data.findings(review.id))
                .filter((f) => f.status === "confirmed")
                .map(toFinding),
            }
          : undefined;
      const outcome = await runReview({
        phase: review.phase,
        prior,
        engine,
        fix,
        target: sources.target,
        repo: sources.repo,
        model,
        modelId: review.model ?? "unknown",
        signal,
        budgets: opts.budgets,
        onEvent: (event) =>
          event.kind === "note"
            ? data.addEvent(review, "note", { text: event.text }, event.agent)
            : data.addEvent(review, "step", event.step, event.agent),
      });
      if (outcome.status === "proposed") {
        await end(job, review, { status: "waiting_for_sign_off" }, (tx) =>
          tx.proposed(review, {
            tokens: review.tokens + outcome.tokens,
            // A reason only when a confirmed finding got no proposal.
            ...(outcome.reason.startsWith("Proposals wait") ? { reason: outcome.reason } : {}),
            proposals: outcome.proposals,
          }),
        );
      } else if (review.phase === "fix") {
        // A fixer that stopped or failed leaves the review where it was, saying why.
        const reason =
          outcome.status === "stopped" || outcome.status === "failed"
            ? `The fixer didn't finish: ${outcome.reason}`
            : "The fixer didn't finish.";
        await end(
          job,
          review,
          { status: "waiting_for_sign_off", reason },
          (tx) =>
            tx.proposed(review, { tokens: review.tokens + outcome.tokens, reason, proposals: [] }),
          troubleOf(outcome),
        );
      } else if (outcome.status === "planned") {
        await end(job, review, { status: "waiting_for_plan" }, (tx) =>
          tx.planned(review, {
            tokens: outcome.tokens,
            map: outcome.map,
            threats: outcome.threats,
          }),
        );
      } else if (outcome.status === "decided") {
        // One finding for each test that broke, linked to the accepted threats behind it.
        const { decision, trace, map } = outcome;
        const findings = findingsFrom(decision, trace.steps, await data.threats(review.id));
        await end(
          job,
          review,
          { status: "waiting_for_sign_off", decision: decision.result },
          async (tx) => {
            await tx.addFindings(review, findings);
            await tx.finish(review.id, {
              status: "waiting_for_sign_off",
              tokens: review.tokens + outcome.tokens,
              proposed: decision,
              trace,
              map,
            });
          },
        );
      } else {
        const { status, reason, tokens } = outcome;
        await end(
          job,
          review,
          { status, reason },
          (tx) => tx.finish(review.id, { status, reason, tokens }),
          troubleOf(outcome),
        );
      }
    } finally {
      clearInterval(watch);
    }
  }

  /**
   * The retest phase: the tests behind every finding that isn't a false positive, rerun twice on
   * the same plan and engine version. The review goes back to the architect either way.
   */
  async function retest(
    job: JobContext,
    model: LanguageModel,
    review: Review,
    sources: Prepared,
    prior: Step[],
    signal: AbortSignal,
  ): Promise<void> {
    const data = reviews(job.db);
    const asked = review.retest as { all?: unknown } | null;
    const all = asked?.all === true;
    const back = async (
      tokens: number,
      reason: string | null,
      summary: string | null,
      results: Parameters<Reviews["retested"]>[1]["results"],
      trouble?: "failed" | "limit",
    ) => {
      const why = reason ? { reason } : {};
      await end(
        job,
        review,
        { status: "waiting_for_sign_off", ...why },
        (tx) =>
          tx.retested(review, {
            tokens: review.tokens + tokens,
            ...why,
            all,
            summary,
            results,
          }),
        trouble,
      );
    };
    if (!sources.target) {
      await back(
        0,
        "The retest needs the approved test endpoint, and this review has none.",
        null,
        [],
      );
      return;
    }
    const saved = review.testPlan as { fixed?: unknown } | null;
    const fixed = Array.isArray(saved?.fixed)
      ? saved.fixed.filter((t): t is string => typeof t === "string")
      : [];
    const proposed = review.proposed as { engine?: { version?: unknown } } | null;
    const version = proposed?.engine?.version;
    const outcome = await runRetest({
      target: sources.target,
      findings: (await data.findings(review.id))
        .filter((f) => f.status !== "false_positive")
        .map(toFinding),
      all,
      plan: { fixed, engine: enginePlan(review.testPlan) },
      engineVersion: typeof version === "string" ? version : ENGINE.version,
      writer:
        opts.writer === undefined ? modelWriter(model, review.model ?? "unknown") : opts.writer,
      prior,
      signal,
      onEvent: (event) =>
        event.kind === "note"
          ? data.addEvent(review, "note", { text: event.text }, event.agent)
          : data.addEvent(review, "step", event.step, event.agent),
    });
    if (outcome.status === "retested") {
      await back(
        outcome.tokens,
        null,
        outcome.reason,
        outcome.results.map(({ finding, test, title, outcome: o, why, step }) => ({
          finding,
          test,
          title,
          outcome: o,
          why,
          step,
        })),
      );
    } else {
      const reason = `The retest didn't finish: ${outcome.reason}`;
      await back(outcome.tokens, reason, null, [], troubleOf(outcome));
    }
  }

  /** Map controls: the compliance mapper maps the review to the checked control table. */
  async function mapControls(
    job: JobContext,
    model: LanguageModel,
    review: Review,
    prior: Step[],
    signal: AbortSignal,
  ): Promise<void> {
    const data = reviews(job.db);
    const outcome = await runControlMapping({
      findings: (await data.findings(review.id)).map((f) => ({
        id: f.id,
        test: f.test,
        title: f.title,
        status: f.status,
        owner: f.owner,
        expiresOn: f.expiresOn,
        retest: f.retest,
      })),
      proposals: await data.proposals(review.id),
      model,
      prior,
      signal,
      onEvent: (event) =>
        event.kind === "note"
          ? data.addEvent(review, "note", { text: event.text }, event.agent)
          : data.addEvent(review, "step", event.step, event.agent),
    });
    const reason =
      outcome.status === "mapped" ? null : `The compliance mapper didn't finish: ${outcome.reason}`;
    const why = reason ? { reason } : {};
    await end(
      job,
      review,
      { status: "waiting_for_sign_off", ...why },
      (tx) =>
        tx.mapped(review, {
          tokens: review.tokens + outcome.tokens,
          ...why,
          mappings: outcome.status === "mapped" ? outcome.mappings : null,
        }),
      troubleOf(outcome),
    );
  }

  return {
    run: (job, context) => run(job.ref, context),
    failed: (tx, job, reason) => reviews(tx).fail({ id: job.ref, orgId: job.orgId }, reason),
  };
}

/** A saved finding as the review engine takes it. */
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
  evidence: f.evidence as Finding["evidence"],
  fix: f.fix,
});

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

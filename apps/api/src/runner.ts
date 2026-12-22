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
import { type Prepared, type Prepare, Refused } from "./prepare.ts";
import type { Review, ReviewFinding, Reviews } from "./reviews.ts";

// The job runner: takes queued reviews from the database one at a time and runs each outside
// the request that queued it. Each note and trace step is saved as it happens, so the desk can
// stream it, and the stop button is checked while the review runs.

export interface RunnerOptions {
  data: Reviews;
  model: LanguageModel;
  /** Reads the review's sources from the database: an approved endpoint and the repository. */
  prepare: Prepare;
  budgets: Partial<Budgets>;
  /** Writes the test engine's messages. Default: the review's own model. */
  writer?: EngineWriter | null;
  /** How often to look for queued work and for the stop button, in milliseconds. */
  pollMs?: number;
  log?: (message: string) => void;
}

export interface Runner {
  start(): void;
  /** Look for queued work now, rather than at the next poll. */
  nudge(): void;
  /** Finishes the review in hand, then stops taking work. */
  close(): Promise<void>;
  /** Resolves once nothing is queued or running. For tests. */
  idle(): Promise<void>;
}

export function createRunner(opts: RunnerOptions): Runner {
  const pollMs = opts.pollMs ?? 1000;
  const log =
    opts.log ??
    ((message: string) => {
      console.log(message);
    });
  const state = { running: false };
  const live = () => state.running;
  let loop: Promise<void> | null = null;
  let wake: (() => void) | null = null;
  let idleWaiters: (() => void)[] = [];

  const sleep = () =>
    new Promise<void>((resolve) => {
      const timer = setTimeout(done, pollMs);
      function done() {
        clearTimeout(timer);
        wake = null;
        resolve();
      }
      wake = done;
    });

  async function run(review: Review): Promise<void> {
    const { data } = opts;
    const say = (
      kind: "note" | "step" | "status",
      payload: unknown,
      agent: { id: string; version: string } | null = null,
    ) => data.addEvent(review, kind, payload, agent);
    await say("status", { status: "running" });

    let sources: Prepared;
    try {
      sources = await opts.prepare(review);
      if (sources.repo) await data.recordCommit(review.id, sources.repo.commit);
    } catch (error) {
      const reason =
        error instanceof Refused ? error.message : "The review couldn't read its sources.";
      if (!(error instanceof Refused)) {
        log(
          `Review ${review.id} couldn't start: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
      await data.finish(review.id, { status: "failed", reason, tokens: 0 });
      await say("status", { status: "failed", reason });
      return;
    }

    const stop = new AbortController();
    const watch = setInterval(() => {
      void data.stopRequested(review.id).then(
        (asked) => {
          if (asked) stop.abort();
        },
        () => undefined,
      );
    }, pollMs);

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
                  ? modelWriter(opts.model, review.model ?? "unknown")
                  : opts.writer,
            }
          : undefined;
      if (review.phase === "controls") {
        await mapControls(review, prior?.steps ?? [], stop.signal);
        return;
      }
      if (review.phase === "retest") {
        await retest(review, sources, prior?.steps ?? [], stop.signal);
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
        model: opts.model,
        modelId: review.model ?? "unknown",
        signal: stop.signal,
        budgets: opts.budgets,
        onEvent: (event) =>
          event.kind === "note"
            ? say("note", { text: event.text }, event.agent)
            : say("step", event.step, event.agent),
      });
      if (outcome.status === "proposed") {
        await data.proposed(review, {
          tokens: review.tokens + outcome.tokens,
          // A reason only when a confirmed finding got no proposal.
          ...(outcome.reason.startsWith("Proposals wait") ? { reason: outcome.reason } : {}),
          proposals: outcome.proposals,
        });
        await say("status", { status: "waiting_for_sign_off" });
      } else if (review.phase === "fix") {
        // A fixer that stopped or failed leaves the review where it was, saying why.
        const reason =
          outcome.status === "stopped" || outcome.status === "failed"
            ? `The fixer didn't finish: ${outcome.reason}`
            : "The fixer didn't finish.";
        await data.proposed(review, {
          tokens: review.tokens + outcome.tokens,
          reason,
          proposals: [],
        });
        await say("status", { status: "waiting_for_sign_off", reason });
      } else if (outcome.status === "planned") {
        await data.planned(review, {
          tokens: outcome.tokens,
          map: outcome.map,
          threats: outcome.threats,
        });
        await say("status", { status: "waiting_for_plan" });
      } else if (outcome.status === "decided") {
        // One finding for each test that broke, linked to the accepted threats behind it.
        const threats = await data.threats(review.id);
        await data.addFindings(
          review,
          findingsFrom(outcome.decision, outcome.trace.steps, threats),
        );
        await data.finish(review.id, {
          status: "waiting_for_sign_off",
          tokens: review.tokens + outcome.tokens,
          proposed: outcome.decision,
          trace: outcome.trace,
          map: outcome.map,
        });
        await say("status", { status: "waiting_for_sign_off", decision: outcome.decision.result });
      } else {
        await data.finish(review.id, {
          status: outcome.status,
          reason: outcome.reason,
          tokens: outcome.tokens,
        });
        await say("status", { status: outcome.status, reason: outcome.reason });
      }
    } catch (error) {
      // A database error mid-review: record what we can.
      const reason = "The review hit an error in the API.";
      log(`Review ${review.id} failed: ${error instanceof Error ? error.message : String(error)}`);
      await data.finish(review.id, { status: "failed", reason, tokens: 0 }).catch(() => undefined);
      await say("status", { status: "failed", reason }).catch(() => undefined);
    } finally {
      clearInterval(watch);
    }
  }

  /**
   * The retest phase: the tests behind every finding that isn't a false positive, rerun twice on
   * the same plan and engine version. The review goes back to the architect either way.
   */
  async function retest(
    review: Review,
    sources: Prepared,
    prior: Step[],
    signal: AbortSignal,
  ): Promise<void> {
    const { data } = opts;
    const asked = review.retest as { all?: unknown } | null;
    const all = asked?.all === true;
    const back = async (
      tokens: number,
      reason: string | null,
      summary: string | null,
      results: Parameters<Reviews["retested"]>[1]["results"],
    ) => {
      await data.retested(review, {
        tokens: review.tokens + tokens,
        ...(reason ? { reason } : {}),
        all,
        summary,
        results,
      });
      await data.addEvent(
        review,
        "status",
        { status: "waiting_for_sign_off", ...(reason ? { reason } : {}) },
        null,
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
        opts.writer === undefined
          ? modelWriter(opts.model, review.model ?? "unknown")
          : opts.writer,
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
      await back(outcome.tokens, `The retest didn't finish: ${outcome.reason}`, null, []);
    }
  }

  /** Map controls: the compliance mapper maps the review to the checked control table. */
  async function mapControls(review: Review, prior: Step[], signal: AbortSignal): Promise<void> {
    const { data } = opts;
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
      model: opts.model,
      prior,
      signal,
      onEvent: (event) =>
        event.kind === "note"
          ? data.addEvent(review, "note", { text: event.text }, event.agent)
          : data.addEvent(review, "step", event.step, event.agent),
    });
    const reason =
      outcome.status === "mapped" ? null : `The compliance mapper didn't finish: ${outcome.reason}`;
    await data.mapped(review, {
      tokens: review.tokens + outcome.tokens,
      ...(reason ? { reason } : {}),
      mappings: outcome.status === "mapped" ? outcome.mappings : null,
    });
    await data.addEvent(
      review,
      "status",
      { status: "waiting_for_sign_off", ...(reason ? { reason } : {}) },
      null,
    );
  }

  async function work(): Promise<void> {
    while (live()) {
      let review: Review | null = null;
      try {
        review = await opts.data.claimNext();
      } catch (error) {
        log(
          `The runner couldn't read the queue: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
      if (review) {
        await run(review);
        continue;
      }
      const waiters = idleWaiters;
      idleWaiters = [];
      for (const resolve of waiters) resolve();
      if (live()) await sleep();
    }
  }

  return {
    start() {
      if (state.running) return;
      state.running = true;
      loop = opts.data.recover().then(
        (failed) => {
          if (failed > 0)
            log(`${String(failed)} review(s) left running at the last stop marked failed`);
          return work();
        },
        () => work(),
      );
    },
    nudge() {
      wake?.();
    },
    async close() {
      state.running = false;
      wake?.();
      await loop;
    },
    idle() {
      return new Promise((resolve) => {
        idleWaiters.push(resolve);
        wake?.();
      });
    },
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

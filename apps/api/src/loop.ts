import { randomUUID } from "node:crypto";
import { type LanguageModel, metered, type StepStore } from "@arch-desk/engine";
import { saveUsage } from "./budget.ts";
import type { Db } from "./db.ts";
import {
  checkIn,
  checkOut,
  claim,
  fenced,
  finish,
  heartbeat,
  type Job,
  type JobEnd,
  type Lease,
  LeaseLost,
  release,
  requeueExpired,
  stepStore,
} from "./jobs.ts";

// Works the queue: claims jobs up to a limit, runs them side by side, and keeps each lease alive.
// apps/worker runs it in production. It lives here, beside the queue, so the server's tests can run
// the same loop in process.

export interface JobContext {
  /** Aborted when the job is no longer this worker's: stop, and save nothing. */
  signal: AbortSignal;
  /** The database, while the lease lasts. Every query throws LeaseLost after that. */
  db: Db;
  /** Where the job's workflow saves its steps. */
  store: StepStore;
  /**
   * The same model, with what each call uses saved for the monthly budget. It's saved even once
   * the lease is gone, because the money is spent all the same.
   */
  meter(model: LanguageModel, agent?: string): LanguageModel;
  /** Ends the job, with the work's own record in the same transaction. Default: done. */
  finish(end: JobEnd, also?: (tx: Db) => Promise<void>): Promise<void>;
}

export interface JobHandler {
  /** Does the work. It may start again from the top after a crash, with its saved steps kept. */
  run(job: Job, context: JobContext): Promise<void>;
  /** The job failed for good: it threw, or it kept losing its worker. Say so on the record. */
  failed?(tx: Db, job: Job, reason: string): Promise<void>;
}

/** What runs each kind of job. */
export type JobHandlers = Record<string, JobHandler>;

export interface LoopOptions {
  db: Db;
  handlers: JobHandlers;
  hasModel: boolean;
  /** Jobs at once. Default 10. */
  concurrency?: number;
  /** How often to look for queued work, in milliseconds. */
  pollMs?: number;
  /** How long a job stays with a worker that has gone quiet. */
  leaseMs?: number;
  /** Called each time the worker has checked in with the database. */
  onCheckIn?: () => void;
  log?: (message: string) => void;
}

export interface Loop {
  /** This worker's id. */
  worker: string;
  start(): void;
  /** Look for queued work now, rather than at the next poll. */
  nudge(): void;
  /**
   * Stops taking work and lets what's running finish. After graceMs the rest is handed back, for
   * another worker to carry on. Default: wait for all of it.
   */
  close(graceMs?: number): Promise<void>;
  /** Resolves once nothing is queued or running. For tests. */
  idle(): Promise<void>;
}

const CHECK_IN_MS = 10_000;
/** How long work that was handed back gets to notice. */
const SETTLE_MS = 2000;

const text = (error: unknown) => (error instanceof Error ? error.message : String(error));

export function createLoop(opts: LoopOptions): Loop {
  const { db, handlers } = opts;
  const worker = randomUUID();
  const kinds = Object.keys(handlers);
  const concurrency = opts.concurrency ?? 10;
  const pollMs = opts.pollMs ?? 1000;
  const leaseMs = opts.leaseMs ?? 60_000;
  // Often enough that a slow query or two doesn't cost the lease, and a stopped job ends soon.
  const beatMs = Math.min(leaseMs / 3, 5000);
  const log =
    opts.log ??
    ((message: string) => {
      console.log(message);
    });

  const active = new Set<{ lease: Lease; abort: AbortController; ended: Promise<void> }>();
  const state = { live: false, nudged: false };
  const live = () => state.live;
  let loop: Promise<void> | null = null;
  let checking: ReturnType<typeof setInterval> | null = null;
  let wake: (() => void) | null = null;
  let idleWaiters: (() => void)[] = [];

  const nudge = () => {
    state.nudged = true;
    wake?.();
  };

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

  const sayAlive = () =>
    checkIn(db, { id: worker, hasModel: opts.hasModel }).then(opts.onCheckIn, (error: unknown) => {
      log(`The worker couldn't check in: ${text(error)}`);
    });

  async function run(job: Job, lease: Lease, abort: AbortController): Promise<void> {
    const handler = handlers[job.kind];
    if (!handler) return;
    const progress = { ended: false };
    let renewed = Date.now();
    const beat = setInterval(() => {
      const asked = Date.now();
      // The database hasn't answered for a whole lease, so someone else may have the job.
      if (asked - renewed > leaseMs) abort.abort(new LeaseLost());
      heartbeat(db, lease, leaseMs).then(
        (mine) => {
          if (mine) renewed = asked;
          else abort.abort(new LeaseLost());
        },
        () => undefined,
      );
    }, beatMs);
    const end: JobContext["finish"] = async (how, also) => {
      await finish(db, lease, how, also);
      progress.ended = true;
    };
    try {
      await handler.run(job, {
        signal: abort.signal,
        db: fenced(db, lease),
        store: stepStore(db, lease),
        meter: (model, agent) =>
          metered(model, (call) =>
            saveUsage(db, {
              ...call,
              orgId: job.orgId,
              kind: job.kind,
              ref: job.ref,
              agent: agent ?? null,
            }),
          ),
        finish: end,
      });
      if (!progress.ended) await end({ status: "done" });
    } catch (error) {
      if (error instanceof LeaseLost || abort.signal.aborted) {
        log(`Job ${job.id} is no longer this worker's`);
        return;
      }
      log(`Job ${job.id} (${job.kind}) failed: ${text(error)}`);
      if (progress.ended) return;
      const reason = "The engine hit an error while working on this.";
      // If this fails too, the lease runs out and the job is tried again.
      await end({ status: "failed", error: reason }, async (tx) => {
        await handler.failed?.(tx, job, reason);
      }).catch((caught: unknown) => {
        log(`Job ${job.id} couldn't be marked failed: ${text(caught)}`);
      });
    } finally {
      clearInterval(beat);
    }
  }

  function take(job: Job) {
    const lease: Lease = { id: job.id, worker, attempt: job.attempts };
    const abort = new AbortController();
    const entry = { lease, abort, ended: run(job, lease, abort) };
    active.add(entry);
    void entry.ended.finally(() => {
      active.delete(entry);
      nudge();
    });
  }

  /** Fills the free places. True when it could read the queue. */
  async function fill(): Promise<boolean> {
    if (!kinds.length) return true;
    try {
      const back = await requeueExpired(db, kinds, async (tx, job, reason) => {
        await handlers[job.kind]?.failed?.(tx, job, reason);
      });
      for (const job of back) {
        log(
          `Job ${job.id} lost its worker: ${job.status === "failed" ? "failed" : "queued again"}`,
        );
      }
      while (live() && active.size < concurrency) {
        const job = await claim(db, { worker, kinds, leaseMs });
        if (!job) break;
        take(job);
      }
      return true;
    } catch (error) {
      log(`The worker couldn't read the queue: ${text(error)}`);
      return false;
    }
  }

  async function work(): Promise<void> {
    await sayAlive();
    while (live()) {
      state.nudged = false;
      // Only those who asked before this look at the queue can be told it was empty.
      const asked = idleWaiters;
      idleWaiters = [];
      const read = await fill();
      if (read && active.size === 0) for (const resolve of asked) resolve();
      else idleWaiters.unshift(...asked);
      // A nudge while the queue was being read means look again. nudge() changes it, so a
      // function reads it.
      if (live() && !nudged()) await sleep();
    }
  }
  const nudged = () => state.nudged;

  return {
    worker,
    start() {
      if (state.live) return;
      state.live = true;
      checking = setInterval(() => void sayAlive(), CHECK_IN_MS);
      loop = work();
    },
    nudge,
    async close(graceMs) {
      state.live = false;
      wake?.();
      await loop;
      const all = Promise.allSettled([...active].map((each) => each.ended));
      if (graceMs === undefined) await all;
      else if (active.size && !(await within(all, graceMs))) {
        log(`Handing back ${String(active.size)} unfinished job(s)`);
        // Release first: from here nothing the job does can be saved.
        for (const { lease, abort } of [...active]) {
          await release(db, lease).catch((error: unknown) => {
            log(`Job ${lease.id} couldn't be handed back: ${text(error)}`);
          });
          abort.abort(new LeaseLost());
        }
        await within(all, SETTLE_MS);
      }
      if (checking) clearInterval(checking);
      await checkOut(db, worker).catch(() => undefined);
    },
    idle() {
      return new Promise((resolve) => {
        idleWaiters.push(resolve);
        nudge();
      });
    },
  };
}

/** True when the work settles in time. */
async function within(work: Promise<unknown>, ms: number): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<boolean>((resolve) => {
    timer = setTimeout(() => {
      resolve(false);
    }, ms);
  });
  try {
    return await Promise.race([work.then(() => true), late]);
  } finally {
    clearTimeout(timer);
  }
}

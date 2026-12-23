import type { Json, StepStore } from "@arch-desk/engine";
import { heldByBudget } from "./budget.ts";
import type { Db } from "./db.ts";
import { traceFromId } from "./log.ts";
import { beat } from "./uptime.ts";
import { secret, secretJson } from "./vault.ts";

// The engine's queue. The server adds jobs and workers claim them, each with a lease. Everything a
// worker writes goes through its lease: once another worker has the job, the first can't save a
// step, add to the record or finish. Each function takes a Db, so it can join a transaction.

export type JobStatus = "queued" | "running" | "done" | "stopped" | "failed";

export interface Job {
  id: string;
  orgId: string;
  kind: string;
  /** What it works on, such as a review's id. */
  ref: string;
  status: JobStatus;
  /** Times it was claimed. */
  attempts: number;
  /** Times its worker died. */
  crashes: number;
  worker: string | null;
  error: string | null;
  /** The id that follows a design through every log line. */
  traceId: string | null;
  createdAt: string;
  /** When it last joined the queue. */
  queuedAt: string;
  /** When it was first claimed, or first claimed since someone told it to carry on. */
  startedAt: string | null;
  finishedAt: string | null;
}

/** One worker's hold on a job. It stops being good the moment the job is claimed again. */
export interface Lease {
  id: string;
  worker: string;
  attempt: number;
}

export interface JobEnd {
  status: "done" | "stopped" | "failed";
  /** Why it stopped or failed, in plain words. */
  error?: string;
  /** It reached a limit, which an administrator hears about. A failure always counts. */
  trouble?: "limit" | "failed" | undefined;
}

/** Another worker has the job, or it was stopped. This one's work no longer counts. */
export class LeaseLost extends Error {
  constructor() {
    super("This worker no longer holds the job.");
  }
}

/** How many times a job may lose its worker before it fails. */
export const MAX_CRASHES = 3;
/** A worker not seen for this long counts as gone. Workers check in several times as often. */
const SEEN_SECONDS = 30;

interface JobRow {
  id: string;
  org_id: string;
  kind: string;
  ref: string;
  status: JobStatus;
  attempts: number;
  crashes: number;
  worker: string | null;
  error: string | null;
  trace_id: string | null;
  created_at: Date;
  queued_at: Date;
  started_at: Date | null;
  finished_at: Date | null;
}

const iso = (value: Date | null) => (value ? new Date(value).toISOString() : null);

const toJob = (row: JobRow): Job => ({
  id: row.id,
  orgId: row.org_id,
  kind: row.kind,
  ref: row.ref,
  status: row.status,
  attempts: row.attempts,
  crashes: row.crashes,
  worker: row.worker,
  error: row.error,
  traceId: row.trace_id,
  createdAt: new Date(row.created_at).toISOString(),
  queuedAt: new Date(row.queued_at).toISOString(),
  startedAt: iso(row.started_at),
  finishedAt: iso(row.finished_at),
});

/** True for the worker that holds the job now. Parameters 1 to 3 are always the lease. */
const HELD = "id = $1 AND worker = $2 AND attempts = $3 AND status = 'running'";
const held = (lease: Lease) => [lease.id, lease.worker, lease.attempt];

/**
 * Adds a job. Refused by the database while the same work is already queued or running. Work on a
 * design carries the design's trace. Anything else is followed by its own id.
 */
export async function enqueue(
  db: Db,
  job: { orgId: string; kind: string; ref: string; traceId?: string | undefined },
): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    "INSERT INTO jobs (org_id, kind, ref, trace_id) VALUES ($1, $2, $3, $4) RETURNING id",
    [job.orgId, job.kind, job.ref, job.traceId ?? traceFromId(job.ref)],
  );
  if (!rows[0]) throw new Error("The job wasn't saved");
  return rows[0].id;
}

/** The latest job for one piece of work, or null. */
export async function latest(db: Db, work: { kind: string; ref: string }): Promise<Job | null> {
  const { rows } = await db.query<JobRow>(
    "SELECT * FROM jobs WHERE kind = $1 AND ref = $2 ORDER BY created_at DESC LIMIT 1",
    [work.kind, work.ref],
  );
  return rows[0] ? toJob(rows[0]) : null;
}

/**
 * Takes the oldest queued job of these kinds, so two workers never take the same one. New work
 * stays in the queue while its organisation's monthly budget is used up.
 */
export async function claim(
  db: Db,
  by: { worker: string; kinds: string[]; leaseMs: number },
): Promise<Job | null> {
  const { rows } = await db.query<JobRow>(
    `UPDATE jobs SET status = 'running', worker = $1, attempts = attempts + 1,
            lease_until = now() + $2 * interval '1 millisecond',
            started_at = COALESCE(started_at, now())
      WHERE id = (SELECT id FROM jobs j WHERE status = 'queued' AND kind = ANY($3::text[])
                     AND NOT ${heldByBudget("j")}
                   ORDER BY created_at LIMIT 1 FOR UPDATE SKIP LOCKED)
      RETURNING *`,
    [by.worker, by.leaseMs, by.kinds],
  );
  return rows[0] ? toJob(rows[0]) : null;
}

/** Renews the lease. False: it's gone, so stop working. */
export async function heartbeat(db: Db, lease: Lease, leaseMs: number): Promise<boolean> {
  const { rows } = await db.query(
    `UPDATE jobs SET lease_until = now() + $4 * interval '1 millisecond' WHERE ${HELD} RETURNING id`,
    [...held(lease), leaseMs],
  );
  return rows.length > 0;
}

/**
 * Puts jobs whose worker died back in the queue. One that has lost its worker MAX_CRASHES times
 * fails instead, and failed() records that in the same transaction.
 */
export async function requeueExpired(
  db: Db,
  kinds: string[],
  failed: (tx: Db, job: Job, reason: string) => Promise<void>,
): Promise<Job[]> {
  return db.transaction(async (tx) => {
    const { rows } = await tx.query<JobRow>(
      `SELECT * FROM jobs WHERE status = 'running' AND lease_until < now() AND kind = ANY($1::text[])
        ORDER BY created_at FOR UPDATE SKIP LOCKED`,
      [kinds],
    );
    const jobs: Job[] = [];
    for (const row of rows) {
      const crashes = row.crashes + 1;
      const reason =
        crashes >= MAX_CRASHES
          ? `The engine stopped ${String(crashes)} times while working on this, so it won't try again.`
          : null;
      const { rows: changed } = await tx.query<JobRow>(
        `UPDATE jobs SET status = $2, crashes = $3, error = $4, lease_until = NULL,
                finished_at = CASE WHEN $4::text IS NULL THEN NULL ELSE now() END,
                trouble = CASE WHEN $4::text IS NULL THEN NULL ELSE 'failed' END,
                queued_at = CASE WHEN $4::text IS NULL THEN now() ELSE queued_at END
          WHERE id = $1 RETURNING *`,
        [row.id, reason ? "failed" : "queued", crashes, reason],
      );
      if (!changed[0]) continue;
      const job = toJob(changed[0]);
      if (reason) await failed(tx, job, reason);
      jobs.push(job);
    }
    return jobs;
  });
}

/** Hands a job back unfinished, for the next worker. Not a crash, so it doesn't count as one. */
export async function release(db: Db, lease: Lease): Promise<void> {
  await db.query(
    `UPDATE jobs SET status = 'queued', worker = NULL, lease_until = NULL, queued_at = now()
      WHERE ${HELD}`,
    held(lease),
  );
}

/** Ends the job. also() lands in the same transaction, so the job and its record always agree. */
export async function finish(
  db: Db,
  lease: Lease,
  end: JobEnd,
  also?: (tx: Db) => Promise<void>,
): Promise<void> {
  await db.transaction(async (tx) => {
    const { rows } = await tx.query(
      `UPDATE jobs SET status = $4, error = $5, trouble = $6, lease_until = NULL,
              finished_at = now()
        WHERE ${HELD} RETURNING id`,
      [
        ...held(lease),
        end.status,
        secret(end.error),
        end.trouble ?? (end.status === "failed" ? "failed" : null),
      ],
    );
    if (!rows.length) throw new LeaseLost();
    await also?.(tx);
  });
}

/**
 * Stops the work's job, and says whether there was one to stop. A worker in the middle of it finds
 * out at its next heartbeat and can save nothing more. With onlyIdle, a job that a live worker has
 * is left alone, for work that ends in its own way.
 */
export async function cancel(
  db: Db,
  work: { kind: string; ref: string },
  { onlyIdle = false } = {},
): Promise<boolean> {
  const { rows } = await db.query(
    `UPDATE jobs SET status = 'stopped', lease_until = NULL, finished_at = now()
      WHERE kind = $1 AND ref = $2
        AND (status = 'queued' OR (status = 'running' AND (lease_until < now() OR NOT $3::boolean)))
      RETURNING id`,
    [work.kind, work.ref, onlyIdle],
  );
  return rows.length > 0;
}

/**
 * Queues a stopped or failed job again. It keeps its saved steps, so it carries on from them. Its
 * limits start again, because a person said to go on.
 */
export async function resume(db: Db, id: string): Promise<boolean> {
  const { rows } = await db.query(
    `UPDATE jobs SET status = 'queued', crashes = 0, error = NULL, trouble = NULL, worker = NULL,
            queued_at = now(), started_at = NULL, finished_at = NULL
      WHERE id = $1 AND status IN ('stopped', 'failed') RETURNING id`,
    [id],
  );
  return rows.length > 0;
}

/** The same database, but every query first checks the lease, and throws LeaseLost without it. */
export function fenced(db: Db, lease: Lease): Db {
  const inside = <T>(work: (tx: Db) => Promise<T>) =>
    db.transaction(async (tx) => {
      // Locks the job, so it can't change hands until this write has landed.
      const { rows } = await tx.query(`SELECT id FROM jobs WHERE ${HELD} FOR UPDATE`, held(lease));
      if (!rows.length) throw new LeaseLost();
      return work(tx);
    });
  return {
    query: (sql, params) => inside((tx) => tx.query(sql, params)),
    exec: (sql) => inside((tx) => tx.exec(sql)),
    transaction: inside,
    close: () => Promise.resolve(),
  };
}

/** The job's saved steps, for runWorkflow. */
export function stepStore(db: Db, lease: Lease): StepStore {
  const mine = fenced(db, lease);
  return {
    async load() {
      const { rows } = await mine.query<{ step: string; result: Json }>(
        "SELECT step, result FROM job_steps WHERE job_id = $1",
        [lease.id],
      );
      return Object.fromEntries(rows.map((row) => [row.step, row.result]));
    },
    async save(step, result, attempts) {
      await mine.query(
        "INSERT INTO job_steps (job_id, step, result, attempts) VALUES ($1, $2, $3::jsonb, $4)",
        [lease.id, step, secretJson(result), attempts],
      );
    },
  };
}

/** A worker says it's alive, and whether it has a model to run reviews on. */
export async function checkIn(db: Db, worker: { id: string; hasModel: boolean }): Promise<void> {
  await db.query(
    `INSERT INTO engine_status (worker, has_model) VALUES ($1, $2)
     ON CONFLICT (worker) DO UPDATE SET seen_at = now(), has_model = EXCLUDED.has_model`,
    [worker.id, worker.hasModel],
  );
  // A worker that died never checks out, so its row is cleared here.
  await db.query("DELETE FROM engine_status WHERE seen_at < now() - interval '1 day'");
  await beat(db, "engine");
}

export async function checkOut(db: Db, worker: string): Promise<void> {
  await db.query("DELETE FROM engine_status WHERE worker = $1", [worker]);
}

/** Whether an engine is running, and whether any of them has a model. */
export async function engineStatus(db: Db): Promise<{ running: boolean; hasModel: boolean }> {
  const { rows } = await db.query<{ n: number; models: boolean | null }>(
    `SELECT count(*)::int AS n, bool_or(has_model) AS models FROM engine_status
      WHERE seen_at > now() - $1 * interval '1 second'`,
    [SEEN_SECONDS],
  );
  return { running: (rows[0]?.n ?? 0) > 0, hasModel: rows[0]?.models ?? false };
}

/** Why the engine can't take this work now, or null when one with a model is running. */
export async function noEngine(db: Db, what = "Reviews can't run yet"): Promise<string | null> {
  const engine = await engineStatus(db);
  if (engine.hasModel) return null;
  return engine.running
    ? `${what}: the review engine has no model key.`
    : `${what}: the review engine isn't running.`;
}

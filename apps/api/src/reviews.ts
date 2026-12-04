import type { Db } from "./db.js";

// Reads and writes for reviews and their events: what the desk routes and the job runner use.

/** Where a review is. queued and running are active: a system has at most one active review. */
export type ReviewStatus =
  "queued" | "running" | "waiting_for_sign_off" | "signed" | "stopped" | "failed";

export const ACTIVE: readonly ReviewStatus[] = ["queued", "running"];

export interface System {
  id: string;
  orgId: string;
  orgName: string;
  name: string;
  reviewTarget: string | null;
}

export interface Review {
  id: string;
  orgId: string;
  systemId: string;
  status: ReviewStatus;
  target: string | null;
  model: string | null;
  methodVersion: string;
  stopRequested: boolean;
  reason: string | null;
  tokens: number;
  proposed: unknown;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
}

export interface ReviewEventRow {
  seq: number;
  kind: "note" | "step" | "status";
  data: unknown;
  /** The agent card and version a note or step came from. */
  agent: { id: string; version: string } | null;
  at: string;
}

interface ReviewRow {
  id: string;
  org_id: string;
  system_id: string;
  status: ReviewStatus;
  target: string | null;
  model: string | null;
  method_version: string;
  stop_requested: boolean;
  reason: string | null;
  tokens: number;
  proposed: unknown;
  created_at: Date;
  started_at: Date | null;
  finished_at: Date | null;
}

const iso = (value: Date | null) => (value ? new Date(value).toISOString() : null);

const toReview = (row: ReviewRow): Review => ({
  id: row.id,
  orgId: row.org_id,
  systemId: row.system_id,
  status: row.status,
  target: row.target,
  model: row.model,
  methodVersion: row.method_version,
  stopRequested: row.stop_requested,
  reason: row.reason,
  tokens: row.tokens,
  proposed: row.proposed,
  createdAt: new Date(row.created_at).toISOString(),
  startedAt: iso(row.started_at),
  finishedAt: iso(row.finished_at),
});

/** A second review for a system that already has one queued or running. */
export class AlreadyRunning extends Error {}

const isUniqueViolation = (error: unknown) =>
  typeof error === "object" && error !== null && "code" in error && error.code === "23505";

export function reviews(db: Db) {
  async function addEvent(
    review: { id: string; orgId: string },
    kind: ReviewEventRow["kind"],
    data: unknown,
    agent: ReviewEventRow["agent"] = null,
  ): Promise<void> {
    await db.query(
      `INSERT INTO review_events (review_id, seq, org_id, kind, data, agent, agent_version)
       SELECT $1, COALESCE(MAX(seq), 0) + 1, $2, $3, $4::jsonb, $5, $6
         FROM review_events WHERE review_id = $1`,
      [
        review.id,
        review.orgId,
        kind,
        JSON.stringify(data),
        agent?.id ?? null,
        agent?.version ?? null,
      ],
    );
  }

  return {
    addEvent,

    async systems(): Promise<(System & { activeReview: string | null })[]> {
      const { rows } = await db.query<{
        id: string;
        org_id: string;
        org_name: string;
        name: string;
        review_target: string | null;
        active_review: string | null;
      }>(
        `SELECT s.id, s.org_id, o.name AS org_name, s.name, s.review_target,
                (SELECT r.id FROM reviews r
                  WHERE r.system_id = s.id AND r.status IN ('queued', 'running') LIMIT 1) AS active_review
           FROM ai_systems s JOIN organisations o ON o.id = s.org_id
          ORDER BY o.name, s.name`,
      );
      return rows.map((row) => ({
        id: row.id,
        orgId: row.org_id,
        orgName: row.org_name,
        name: row.name,
        reviewTarget: row.review_target,
        activeReview: row.active_review,
      }));
    },

    async system(id: string): Promise<System | null> {
      const all = await this.systems();
      return all.find((each) => each.id === id) ?? null;
    },

    /** Queues a review and logs who asked. Refused while the system has one queued or running. */
    async queue(input: {
      system: System;
      target: string;
      model: string;
      methodVersion: string;
      byId: string;
    }): Promise<Review> {
      try {
        return await db.transaction(async (tx) => {
          const { rows } = await tx.query<ReviewRow>(
            `INSERT INTO reviews (org_id, system_id, method_version, status, target, model, started_by)
             VALUES ($1, $2, $3, 'queued', $4, $5, $6) RETURNING *`,
            [
              input.system.orgId,
              input.system.id,
              input.methodVersion,
              input.target,
              input.model,
              input.byId,
            ],
          );
          const row = rows[0];
          if (!row) throw new Error("The review wasn't saved");
          await tx.query(
            `INSERT INTO audit_log (actor_id, org_id, action, detail)
             VALUES ($1, $2, 'review.start', $3::jsonb)`,
            [
              input.byId,
              input.system.orgId,
              JSON.stringify({ review: row.id, system: input.system.id, target: input.target }),
            ],
          );
          return toReview(row);
        });
      } catch (error) {
        if (isUniqueViolation(error)) throw new AlreadyRunning();
        throw error;
      }
    },

    async review(id: string): Promise<Review | null> {
      // Not a uuid: no such review, rather than a database error.
      if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
      const { rows } = await db.query<ReviewRow>("SELECT * FROM reviews WHERE id = $1", [id]);
      const row = rows[0];
      return row ? toReview(row) : null;
    },

    /** The review's trace, once it has one. */
    async trace(id: string): Promise<unknown> {
      const { rows } = await db.query<{ trace: unknown }>(
        "SELECT trace FROM reviews WHERE id = $1",
        [id],
      );
      return rows[0]?.trace ?? null;
    },

    async list(limit = 20): Promise<Review[]> {
      const { rows } = await db.query<ReviewRow>(
        "SELECT * FROM reviews ORDER BY created_at DESC LIMIT $1",
        [limit],
      );
      return rows.map(toReview);
    },

    async events(reviewId: string, afterSeq = 0): Promise<ReviewEventRow[]> {
      const { rows } = await db.query<{
        seq: number;
        kind: ReviewEventRow["kind"];
        data: unknown;
        agent: string | null;
        agent_version: string | null;
        at: Date;
      }>(
        `SELECT seq, kind, data, agent, agent_version, at FROM review_events
          WHERE review_id = $1 AND seq > $2 ORDER BY seq`,
        [reviewId, afterSeq],
      );
      return rows.map((row) => ({
        seq: row.seq,
        kind: row.kind,
        data: row.data,
        agent:
          row.agent && row.agent_version ? { id: row.agent, version: row.agent_version } : null,
        at: new Date(row.at).toISOString(),
      }));
    },

    /** The runner takes the oldest queued review, so two runners never take the same one. */
    async claimNext(): Promise<Review | null> {
      const { rows } = await db.query<ReviewRow>(
        `UPDATE reviews SET status = 'running', started_at = now(), updated_at = now()
          WHERE id = (SELECT id FROM reviews WHERE status = 'queued'
                       ORDER BY created_at LIMIT 1 FOR UPDATE SKIP LOCKED)
          RETURNING *`,
      );
      const row = rows[0];
      return row ? toReview(row) : null;
    },

    /** The stop button. A queued review stops at once; a running one when the runner sees it. */
    async requestStop(review: Review, byId: string): Promise<void> {
      await db.transaction(async (tx) => {
        await tx.query(
          `UPDATE reviews SET stop_requested = true, updated_at = now(),
                  status = CASE WHEN status = 'queued' THEN 'stopped' ELSE status END,
                  reason = CASE WHEN status = 'queued' THEN 'Stopped from the desk before it started.' ELSE reason END,
                  finished_at = CASE WHEN status = 'queued' THEN now() ELSE finished_at END
            WHERE id = $1 AND status IN ('queued', 'running')`,
          [review.id],
        );
        await tx.query(
          `INSERT INTO audit_log (actor_id, org_id, action, detail)
           VALUES ($1, $2, 'review.stop', $3::jsonb)`,
          [byId, review.orgId, JSON.stringify({ review: review.id })],
        );
      });
    },

    async stopRequested(id: string): Promise<boolean> {
      const { rows } = await db.query<{ stop_requested: boolean }>(
        "SELECT stop_requested FROM reviews WHERE id = $1",
        [id],
      );
      return rows[0]?.stop_requested ?? true;
    },

    async finish(
      id: string,
      end: {
        status: "waiting_for_sign_off" | "stopped" | "failed";
        reason?: string;
        tokens: number;
        proposed?: unknown;
        trace?: unknown;
      },
    ): Promise<void> {
      await db.query(
        `UPDATE reviews SET status = $2, reason = $3, tokens = $4, proposed = $5::jsonb,
                trace = $6::jsonb, finished_at = now(), updated_at = now()
          WHERE id = $1`,
        [
          id,
          end.status,
          end.reason ?? null,
          end.tokens,
          end.proposed === undefined ? null : JSON.stringify(end.proposed),
          end.trace === undefined ? null : JSON.stringify(end.trace),
        ],
      );
    },

    /** At start: a review left running by a stopped API can't carry on, so it fails, saying why. */
    async recover(): Promise<number> {
      const { rows } = await db.query<{ id: string; org_id: string }>(
        `UPDATE reviews SET status = 'failed', reason = 'The API restarted while the review ran.',
                finished_at = now(), updated_at = now()
          WHERE status = 'running' RETURNING id, org_id`,
      );
      for (const row of rows) {
        await addEvent({ id: row.id, orgId: row.org_id }, "status", {
          status: "failed",
          reason: "The API restarted while the review ran.",
        });
      }
      return rows.length;
    },
  };
}

export type Reviews = ReturnType<typeof reviews>;

import type { Db } from "./db.js";

// Reads and writes for reviews and their events: what the desk routes and the job runner use.

/** Where a review is. queued and running are active: a system has at most one active review. */
export type ReviewStatus =
  "queued" | "running" | "waiting_for_sign_off" | "signed" | "stopped" | "failed";

export const ACTIVE: readonly ReviewStatus[] = ["queued", "running"];

export interface Review {
  id: string;
  orgId: string;
  systemId: string;
  status: ReviewStatus;
  /** The test endpoint's origin, or null for a design review. */
  target: string | null;
  /** The repository the review read, and the commit it read it at. */
  repoFullName: string | null;
  commitSha: string | null;
  model: string | null;
  methodVersion: string;
  stopRequested: boolean;
  reason: string | null;
  tokens: number;
  proposed: unknown;
  /** The system map: the mapper's, as the architect last corrected it. null until there is one. */
  systemMap: unknown;
  mapUpdatedAt: string | null;
  /** The system's name, where the read joined it. */
  systemName: string | null;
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
  repo_full_name: string | null;
  commit_sha: string | null;
  model: string | null;
  method_version: string;
  stop_requested: boolean;
  reason: string | null;
  tokens: number;
  proposed: unknown;
  system_map: unknown;
  map_updated_at: Date | null;
  created_at: Date;
  system_name?: string | null;
  started_at: Date | null;
  finished_at: Date | null;
}

const WITH_SYSTEM =
  "SELECT r.*, s.name AS system_name FROM reviews r JOIN ai_systems s ON s.id = r.system_id";

const iso = (value: Date | null) => (value ? new Date(value).toISOString() : null);

const toReview = (row: ReviewRow): Review => ({
  id: row.id,
  orgId: row.org_id,
  systemId: row.system_id,
  status: row.status,
  target: row.target,
  repoFullName: row.repo_full_name,
  commitSha: row.commit_sha,
  model: row.model,
  methodVersion: row.method_version,
  stopRequested: row.stop_requested,
  reason: row.reason,
  tokens: row.tokens,
  proposed: row.proposed,
  systemMap: row.system_map ?? null,
  mapUpdatedAt: iso(row.map_updated_at),
  systemName: row.system_name ?? null,
  createdAt: new Date(row.created_at).toISOString(),
  startedAt: iso(row.started_at),
  finishedAt: iso(row.finished_at),
});

/** One correction to a review's system map. */
export interface MapEdit {
  by: { id: string; name: string };
  at: string;
  reason: string;
}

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

    /** Queues a review and logs who asked. Refused while the system has one queued or running. */
    async queue(input: {
      system: { id: string; orgId: string };
      /** The approved endpoint's origin, or null for a design review. */
      target: string | null;
      repoFullName: string | null;
      model: string;
      methodVersion: string;
      byId: string;
    }): Promise<Review> {
      try {
        return await db.transaction(async (tx) => {
          const { rows } = await tx.query<ReviewRow>(
            `INSERT INTO reviews
               (org_id, system_id, method_version, status, target, repo_full_name, model, started_by)
             VALUES ($1, $2, $3, 'queued', $4, $5, $6, $7) RETURNING *`,
            [
              input.system.orgId,
              input.system.id,
              input.methodVersion,
              input.target,
              input.repoFullName,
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
              JSON.stringify({
                review: row.id,
                system: input.system.id,
                target: input.target,
                repo: input.repoFullName,
              }),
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
      const { rows } = await db.query<ReviewRow>(`${WITH_SYSTEM} WHERE r.id = $1`, [id]);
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

    /** The latest reviews, of every customer or one organisation, or of one system. */
    async list(
      opts: { orgId?: string; systemId?: string; limit?: number } = {},
    ): Promise<Review[]> {
      const { rows } = await db.query<ReviewRow>(
        `${WITH_SYSTEM}
          WHERE ($1::text IS NULL OR r.org_id = $1) AND ($2::text IS NULL OR r.system_id = $2)
          ORDER BY r.created_at DESC LIMIT $3`,
        [opts.orgId ?? null, opts.systemId ?? null, opts.limit ?? 20],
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

    /** The commit the review read, once the runner has resolved the repository's ref. */
    async recordCommit(id: string, sha: string): Promise<void> {
      await db.query("UPDATE reviews SET commit_sha = $2, updated_at = now() WHERE id = $1", [
        id,
        sha,
      ]);
    },

    /** The architect's correction to the map: kept with the map before it, and logged. */
    async correctMap(review: Review, map: unknown, byId: string, reason: string): Promise<void> {
      await db.transaction(async (tx) => {
        const { rows } = await tx.query<{ system_map: unknown }>(
          "SELECT system_map FROM reviews WHERE id = $1 FOR UPDATE",
          [review.id],
        );
        const before = rows[0]?.system_map ?? null;
        await tx.query(
          `UPDATE reviews SET system_map = $2::jsonb, map_updated_at = now(), updated_at = now()
            WHERE id = $1`,
          [review.id, JSON.stringify(map)],
        );
        await tx.query(
          `INSERT INTO review_map_edits (review_id, org_id, edited_by, reason, before, after)
           VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb)`,
          [review.id, review.orgId, byId, reason, JSON.stringify(before), JSON.stringify(map)],
        );
        await tx.query(
          `INSERT INTO audit_log (actor_id, org_id, action, detail)
           VALUES ($1, $2, 'review.map.correct', $3::jsonb)`,
          [byId, review.orgId, JSON.stringify({ review: review.id, reason })],
        );
      });
    },

    /** The corrections to a review's map, oldest first. */
    async mapEdits(reviewId: string): Promise<MapEdit[]> {
      const { rows } = await db.query<{
        edited_by: string;
        name: string;
        edited_at: Date;
        reason: string;
      }>(
        `SELECT e.edited_by, p.name, e.edited_at, e.reason
           FROM review_map_edits e JOIN people p ON p.id = e.edited_by
          WHERE e.review_id = $1 ORDER BY e.edited_at, e.id`,
        [reviewId],
      );
      return rows.map((row) => ({
        by: { id: row.edited_by, name: row.name },
        at: new Date(row.edited_at).toISOString(),
        reason: row.reason,
      }));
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
        map?: unknown;
      },
    ): Promise<void> {
      await db.query(
        `UPDATE reviews SET status = $2, reason = $3, tokens = $4, proposed = $5::jsonb,
                trace = $6::jsonb, system_map = $7::jsonb,
                map_updated_at = CASE WHEN $7::jsonb IS NULL THEN NULL ELSE now() END,
                finished_at = now(), updated_at = now()
          WHERE id = $1`,
        [
          id,
          end.status,
          end.reason ?? null,
          end.tokens,
          end.proposed === undefined ? null : JSON.stringify(end.proposed),
          end.trace === undefined ? null : JSON.stringify(end.trace),
          end.map === undefined || end.map === null ? null : JSON.stringify(end.map),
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

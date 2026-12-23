import type { Db } from "./db.ts";
import { cancel, enqueue } from "./jobs.ts";

// Reads and writes for reviews and their events: what the desk routes and the job runner use.

/** The kind of job a go-live review queues, one for each phase. The review's id is its ref. */
export const GO_LIVE_REVIEW = "go-live-review";

/** Where a review is. queued and running are active: a system has at most one active review. */
export type ReviewStatus =
  | "queued"
  | "running"
  | "waiting_for_plan"
  | "waiting_for_sign_off"
  | "signed"
  | "stopped"
  | "failed";

/** plan: Scope and the threat model. test: the tests and the proposed decision. */
export type ReviewPhase = "plan" | "test" | "fix" | "retest" | "controls";

export const ACTIVE: readonly ReviewStatus[] = ["queued", "running"];

export interface Review {
  id: string;
  orgId: string;
  systemId: string;
  status: ReviewStatus;
  phase: ReviewPhase;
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
  threatSummary: string | null;
  /** The test plan, once the architect accepted the threat model. */
  testPlan: unknown;
  /** The latest retest: what was asked ({ all }) while queued, then the whole run. */
  retest: unknown;
  /** The compliance mapper's mapping: { mappings: [...] }, or null before one. */
  controls: unknown;
  /** The signed go-live decision, once the architect signs it. */
  signoff: SignOff | null;
  /** The system's name, where the read joined it. */
  systemName: string | null;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
}

/** One condition on a "go with conditions": an action with an owner and a due date. */
export interface Condition {
  text: string;
  owner: string;
  dueOn: string;
}

/** The go-live decision as the architect signed it. */
export interface SignOff {
  result: "go" | "go-with-conditions" | "no-go";
  reasons: string;
  conditions: (Condition & { id: string })[];
  signedBy: { id: string; name: string };
  signedAt: string;
  /** SHA-256 of the evidence pack exactly as issued, and of the raw trace. */
  packSha256: string;
  traceSha256: string;
}

/** A condition with its review and system, for the organisation's Actions page. */
export interface OrgCondition extends Condition {
  id: string;
  reviewId: string;
  systemId: string;
  systemName: string | null;
  result: SignOff["result"];
}

/** A signed review's pack, for the organisation's Evidence page. */
export interface OrgPack {
  reviewId: string;
  systemId: string;
  systemName: string | null;
  result: SignOff["result"];
  signedBy: string;
  signedAt: string;
  sha256: string;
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
  phase: ReviewPhase;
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
  threat_summary: string | null;
  test_plan: unknown;
  retest: unknown;
  controls: unknown;
  signoff: SignOff | null;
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
  phase: row.phase,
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
  threatSummary: row.threat_summary,
  testPlan: row.test_plan ?? null,
  retest: row.retest ?? null,
  controls: row.controls ?? null,
  signoff: row.signoff ?? null,
  systemName: row.system_name ?? null,
  createdAt: new Date(row.created_at).toISOString(),
  startedAt: iso(row.started_at),
  finishedAt: iso(row.finished_at),
});

/** A finding on a review, as the tests made it, and the architect's triage. */
export interface ReviewFinding {
  id: string;
  test: string;
  title: string;
  severity: "critical" | "high" | "medium" | "low" | "info";
  threats: string[];
  asi: string | null;
  component: string | null;
  step: number | null;
  why: string;
  evidence: unknown;
  /** The recommended fix, or the fix the architect confirmed. */
  fix: string;
  status: "open" | "confirmed" | "false_positive" | "accepted_risk";
  owner: string | null;
  expiresOn: string | null;
  reason: string | null;
  decidedBy: { id: string; name: string } | null;
  decidedAt: string | null;
  /** The latest retest of the test behind it, or null before one. */
  retest: { outcome: FindingRetest["outcome"]; why: string; step: number; at: string } | null;
}

/** One retested test, as the retester reports it. finding is null under "Retest all". */
export interface FindingRetest {
  finding: string | null;
  test: string;
  title: string;
  outcome: "fixed" | "broke" | "held" | "error";
  why: string;
  step: number;
}

/** A finding with its review and system, for the organisation's Actions page and risk register. */
export interface OrgFinding extends ReviewFinding {
  reviewId: string;
  systemId: string;
  systemName: string | null;
}

export type FindingTriage =
  | { status: "confirmed"; fix: string; owner: string }
  | { status: "false_positive"; reason: string }
  | { status: "accepted_risk"; owner: string; expiresOn: string; reason: string }
  | { status: "open" };

interface FindingRow {
  data: Omit<
    ReviewFinding,
    "status" | "owner" | "expiresOn" | "reason" | "decidedBy" | "decidedAt" | "severity" | "retest"
  >;
  severity: ReviewFinding["severity"];
  status: ReviewFinding["status"];
  fix: string | null;
  owner: string | null;
  expires_on: Date | string | null;
  reason: string | null;
  decided_by: string | null;
  name: string | null;
  decided_at: Date | null;
  retest: ReviewFinding["retest"];
}

const day = (value: Date | string | null): string | null =>
  value === null
    ? null
    : typeof value === "string"
      ? value.slice(0, 10)
      : value.toISOString().slice(0, 10);

const toFinding = (row: FindingRow): ReviewFinding => ({
  ...row.data,
  severity: row.severity,
  fix: row.fix ?? row.data.fix,
  status: row.status,
  owner: row.owner,
  expiresOn: day(row.expires_on),
  reason: row.reason,
  decidedBy: row.decided_by ? { id: row.decided_by, name: row.name ?? "" } : null,
  decidedAt: iso(row.decided_at),
  retest: row.retest ?? null,
});

const FINDING_COLUMNS = `f.data, f.severity, f.status, f.fix, f.owner, f.expires_on, f.reason,
  f.decided_by, p.name, f.decided_at, f.retest`;

/** A fix or guardrail the fixer proposed, and the architect's call on it. */
export interface ReviewProposal {
  id: string;
  finding: string;
  kind: "fix" | "guardrail";
  target: string;
  change: string;
  explanation: string;
  step: number;
  status: "proposed" | "approved" | "rejected";
  reason: string | null;
  /** What approving it did: the gap closed on a local demo target, or why not. */
  applied: { gap: string; ok: boolean; error?: string } | null;
  decidedBy: { id: string; name: string } | null;
  decidedAt: string | null;
}

/** A threat on a review, and the architect's call on it. */
export interface ReviewThreat {
  id: string;
  title: string;
  component: string;
  maestro: number;
  asi: string;
  likelihood: string;
  impact: string;
  why: string;
  tests: string[];
  status: "proposed" | "accepted" | "dropped";
  edited: boolean;
  decidedBy: { id: string; name: string } | null;
  decidedAt: string | null;
  reason: string | null;
}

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
          await enqueue(tx, { orgId: row.org_id, kind: GO_LIVE_REVIEW, ref: row.id });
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

    /**
     * A phase starts, or starts again after its engine stopped partway. Then what the unfinished
     * try saved is cleared first, so no step is there twice. Earlier phases aren't touched. null
     * when the review was stopped before this.
     */
    async begin(id: string, model: string | null = null): Promise<Review | null> {
      return db.transaction(async (tx) => {
        const { rows } = await tx.query<ReviewRow>(
          `UPDATE reviews SET status = 'running', model = COALESCE($2, model),
                  started_at = COALESCE(started_at, now()), updated_at = now()
            WHERE id = $1 AND status IN ('queued', 'running') RETURNING *`,
          [id, model],
        );
        const row = rows[0];
        if (!row) return null;
        const review = toReview(row);
        const { rows: states } = await tx.query<{ seq: number; status: string }>(
          `SELECT seq, data->>'status' AS status FROM review_events
            WHERE review_id = $1 AND kind = 'status' ORDER BY seq DESC LIMIT 1`,
          [id],
        );
        // Every phase ends with a status of its own, so one that says running never finished.
        const cut = states[0]?.status === "running" ? states[0].seq : null;
        await reviews(tx).addEvent(
          review,
          "status",
          cut === null
            ? { status: "running" }
            : {
                status: "running",
                reason: "The engine stopped partway, so this phase started again.",
                // For a browser that already shows the cleared events.
                clearedAfter: cut,
              },
        );
        if (cut !== null) {
          // Added first and cleared second: numbers are never used twice, so a stream that is
          // following along misses nothing.
          await tx.query(
            `DELETE FROM review_events WHERE review_id = $1 AND seq > $2
                AND seq < (SELECT max(seq) FROM review_events WHERE review_id = $1)`,
            [id, cut],
          );
        }
        return review;
      });
    },

    /**
     * The stop button. A queued or waiting review stops at once, and so does one whose engine has
     * gone. A running one stops when the runner sees it.
     */
    async requestStop(review: Review, byId: string): Promise<void> {
      await db.transaction(async (tx) => {
        const idle = await cancel(tx, { kind: GO_LIVE_REVIEW, ref: review.id }, { onlyIdle: true });
        await tx.query(
          `UPDATE reviews SET stop_requested = true, updated_at = now(),
                  status = CASE WHEN status = 'running' AND NOT $2::boolean THEN status
                    ELSE 'stopped' END,
                  reason = CASE status
                    WHEN 'queued' THEN 'Stopped from the desk before it started.'
                    WHEN 'waiting_for_plan' THEN 'Stopped from the desk before the tests.'
                    ELSE CASE WHEN $2::boolean THEN 'Stopped from the desk.' ELSE reason END END,
                  finished_at = CASE WHEN status = 'running' AND NOT $2::boolean THEN finished_at
                    ELSE now() END
            WHERE id = $1 AND status IN ('queued', 'running', 'waiting_for_plan')`,
          [review.id, idle],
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

    /** The plan phase ended: keep the map and the threats, and wait for the architect. */
    async planned(
      review: Review,
      plan: {
        tokens: number;
        map: unknown;
        threats: { summary: string; threats: { id: string }[] } | null;
      },
    ): Promise<void> {
      await db.transaction(async (tx) => {
        await tx.query(
          `UPDATE reviews SET status = 'waiting_for_plan', tokens = $2, system_map = $3::jsonb,
                  map_updated_at = CASE WHEN $3::jsonb IS NULL THEN NULL ELSE now() END,
                  threat_summary = $4, reason = NULL, updated_at = now()
            WHERE id = $1`,
          [
            review.id,
            plan.tokens,
            plan.map === null ? null : JSON.stringify(plan.map),
            plan.threats?.summary ?? null,
          ],
        );
        for (const [position, threat] of (plan.threats?.threats ?? []).entries()) {
          await tx.query(
            `INSERT INTO review_threats (review_id, id, org_id, position, data)
             VALUES ($1, $2, $3, $4, $5::jsonb)`,
            [review.id, threat.id, review.orgId, position, JSON.stringify(threat)],
          );
        }
      });
    },

    async threats(reviewId: string): Promise<ReviewThreat[]> {
      const { rows } = await db.query<{
        data: Omit<ReviewThreat, "status" | "edited" | "decidedBy" | "decidedAt" | "reason">;
        status: ReviewThreat["status"];
        edited: boolean;
        decided_by: string | null;
        name: string | null;
        decided_at: Date | null;
        reason: string | null;
      }>(
        `SELECT t.data, t.status, t.edited, t.decided_by, p.name, t.decided_at, t.reason
           FROM review_threats t LEFT JOIN people p ON p.id = t.decided_by
          WHERE t.review_id = $1 ORDER BY t.position`,
        [reviewId],
      );
      return rows.map((row) => ({
        ...row.data,
        status: row.status,
        edited: row.edited,
        decidedBy: row.decided_by ? { id: row.decided_by, name: row.name ?? "" } : null,
        decidedAt: iso(row.decided_at),
        reason: row.reason,
      }));
    },

    /** The architect's call on one threat: accept, drop or put back, with any edits. Logged. */
    async decideThreat(
      review: Review,
      threatId: string,
      change: { status: ReviewThreat["status"]; data?: unknown; reason: string | null },
      byId: string,
    ): Promise<boolean> {
      return db.transaction(async (tx) => {
        const { rows: changed } = await tx.query(
          `UPDATE review_threats
              SET status = $3, reason = $4, decided_by = $5, decided_at = now(),
                  data = COALESCE($6::jsonb, data), edited = edited OR $6::jsonb IS NOT NULL
            WHERE review_id = $1 AND id = $2 RETURNING id`,
          [
            review.id,
            threatId,
            change.status,
            change.reason,
            byId,
            change.data === undefined ? null : JSON.stringify(change.data),
          ],
        );
        if (!changed.length) return false;
        await tx.query(
          `INSERT INTO audit_log (actor_id, org_id, action, detail)
           VALUES ($1, $2, 'review.threat.decide', $3::jsonb)`,
          [
            byId,
            review.orgId,
            JSON.stringify({
              review: review.id,
              threat: threatId,
              status: change.status,
              edited: change.data !== undefined,
              reason: change.reason,
            }),
          ],
        );
        return true;
      });
    },

    /** The architect accepts the plan: the review queues again for its test phase. Logged. */
    async acceptPlan(review: Review, plan: unknown, byId: string): Promise<void> {
      await db.transaction(async (tx) => {
        const { rows } = await tx.query(
          `UPDATE reviews SET phase = 'test', status = 'queued', test_plan = $2::jsonb,
                  stop_requested = false, updated_at = now()
            WHERE id = $1 AND status = 'waiting_for_plan' RETURNING id`,
          [review.id, JSON.stringify(plan)],
        );
        if (!rows.length) return;
        await enqueue(tx, { orgId: review.orgId, kind: GO_LIVE_REVIEW, ref: review.id });
        await tx.query(
          `INSERT INTO audit_log (actor_id, org_id, action, detail)
           VALUES ($1, $2, 'review.plan.accept', $3::jsonb)`,
          [byId, review.orgId, JSON.stringify({ review: review.id, plan })],
        );
      });
    },

    /** The steps saved so far, in order: what a later phase carries on from. */
    async steps(reviewId: string): Promise<unknown[]> {
      const { rows } = await db.query<{ data: unknown }>(
        "SELECT data FROM review_events WHERE review_id = $1 AND kind = 'step' ORDER BY seq",
        [reviewId],
      );
      return rows.map((row) => row.data);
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

    /** The architect starts a later phase (fix or retest): the review queues again. Logged. */
    async queuePhase(
      review: Review,
      phase: "fix" | "retest" | "controls",
      byId: string,
      detail: Record<string, unknown> = {},
    ): Promise<boolean> {
      return db.transaction(async (tx) => {
        const { rows } = await tx.query(
          `UPDATE reviews SET phase = $2, status = 'queued', stop_requested = false, reason = NULL,
                  retest = CASE WHEN $2 = 'retest' THEN $3::jsonb ELSE retest END,
                  updated_at = now()
            WHERE id = $1 AND status = 'waiting_for_sign_off' RETURNING id`,
          [review.id, phase, JSON.stringify({ all: detail.all === true })],
        );
        if (!rows.length) return false;
        await enqueue(tx, { orgId: review.orgId, kind: GO_LIVE_REVIEW, ref: review.id });
        await tx.query(
          `INSERT INTO audit_log (actor_id, org_id, action, detail)
           VALUES ($1, $2, $3, $4::jsonb)`,
          [
            byId,
            review.orgId,
            `review.${phase}.start`,
            JSON.stringify({ review: review.id, ...detail }),
          ],
        );
        return true;
      });
    },

    /** The fixer's proposals: saved, and the review waits for the architect again. */
    async proposed(
      review: Review,
      end: {
        tokens: number;
        /** Why nothing (or not everything) was proposed, when the fixer stopped short. */
        reason?: string;
        proposals: Omit<
          ReviewProposal,
          "status" | "reason" | "applied" | "decidedBy" | "decidedAt"
        >[];
      },
    ): Promise<void> {
      await db.transaction(async (tx) => {
        const { rows } = await tx.query<{ n: number }>(
          "SELECT count(*)::int AS n FROM review_proposals WHERE review_id = $1",
          [review.id],
        );
        const start = rows[0]?.n ?? 0;
        for (const [i, p] of end.proposals.entries()) {
          const id = `p${String(start + i + 1)}`;
          await tx.query(
            `INSERT INTO review_proposals (review_id, id, org_id, position, finding, kind, data)
             VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)`,
            [
              review.id,
              id,
              review.orgId,
              start + i,
              p.finding,
              p.kind,
              JSON.stringify({ ...p, id }),
            ],
          );
        }
        await tx.query(
          `UPDATE reviews SET status = 'waiting_for_sign_off', tokens = $2, reason = $3,
                  updated_at = now()
            WHERE id = $1`,
          [review.id, end.tokens, end.reason ?? null],
        );
      });
    },

    /** A retest's results: each finding keeps its latest, and the review waits for sign-off. */
    async retested(
      review: Review,
      end: {
        tokens: number;
        /** Why the retest didn't finish, when it didn't. */
        reason?: string;
        all: boolean;
        summary: string | null;
        results: FindingRetest[];
      },
    ): Promise<void> {
      await db.transaction(async (tx) => {
        const at = new Date().toISOString();
        for (const r of end.results) {
          if (!r.finding) continue;
          await tx.query(
            "UPDATE review_findings SET retest = $3::jsonb WHERE review_id = $1 AND id = $2",
            [
              review.id,
              r.finding,
              JSON.stringify({ outcome: r.outcome, why: r.why, step: r.step, at }),
            ],
          );
        }
        await tx.query(
          `UPDATE reviews SET status = 'waiting_for_sign_off', tokens = $2, reason = $3,
                  retest = $4::jsonb, updated_at = now()
            WHERE id = $1`,
          [
            review.id,
            end.tokens,
            end.reason ?? null,
            JSON.stringify({ at, all: end.all, summary: end.summary, results: end.results }),
          ],
        );
      });
    },

    /** The compliance mapper's mapping, and the review waits for sign-off again. */
    async mapped(
      review: Review,
      end: { tokens: number; reason?: string; mappings: unknown[] | null },
    ): Promise<void> {
      await db.query(
        `UPDATE reviews SET status = 'waiting_for_sign_off', tokens = $2, reason = $3,
                controls = COALESCE($4::jsonb, controls), updated_at = now()
          WHERE id = $1`,
        [
          review.id,
          end.tokens,
          end.reason ?? null,
          end.mappings === null
            ? null
            : JSON.stringify({ at: new Date().toISOString(), mappings: end.mappings }),
        ],
      );
    },

    /**
     * Signs the go-live decision: saves the pack as issued with its hash, the trace, and the
     * conditions, and locks the review. Only from waiting_for_sign_off. Logged.
     */
    async signOff(
      review: Review,
      signoff: SignOff,
      pack: { html: string; trace: unknown },
    ): Promise<boolean> {
      return db.transaction(async (tx) => {
        const { rows } = await tx.query(
          `UPDATE reviews SET status = 'signed', signoff = $2::jsonb, reason = NULL,
                  finished_at = now(), updated_at = now()
            WHERE id = $1 AND status = 'waiting_for_sign_off' RETURNING id`,
          [review.id, JSON.stringify(signoff)],
        );
        if (!rows.length) return false;
        await tx.query(
          `INSERT INTO review_packs (review_id, org_id, html, sha256, trace, trace_sha256)
           VALUES ($1, $2, $3, $4, $5::jsonb, $6)`,
          [
            review.id,
            review.orgId,
            pack.html,
            signoff.packSha256,
            JSON.stringify(pack.trace),
            signoff.traceSha256,
          ],
        );
        for (const [position, c] of signoff.conditions.entries()) {
          await tx.query(
            `INSERT INTO review_conditions (review_id, id, org_id, position, text, owner, due_on)
             VALUES ($1, $2, $3, $4, $5, $6, $7)`,
            [review.id, c.id, review.orgId, position, c.text, c.owner, c.dueOn],
          );
        }
        await tx.query(
          `INSERT INTO audit_log (actor_id, org_id, action, detail)
           VALUES ($1, $2, 'review.sign', $3::jsonb)`,
          [
            signoff.signedBy.id,
            review.orgId,
            JSON.stringify({
              review: review.id,
              result: signoff.result,
              conditions: signoff.conditions.length,
              pack: signoff.packSha256,
              trace: signoff.traceSha256,
            }),
          ],
        );
        return true;
      });
    },

    /** A signed review's pack exactly as issued, and its trace. */
    async pack(
      reviewId: string,
    ): Promise<{ html: string; sha256: string; trace: unknown; traceSha256: string } | null> {
      const { rows } = await db.query<{
        html: string;
        sha256: string;
        trace: unknown;
        trace_sha256: string;
      }>("SELECT html, sha256, trace, trace_sha256 FROM review_packs WHERE review_id = $1", [
        reviewId,
      ]);
      const row = rows[0];
      return row
        ? { html: row.html, sha256: row.sha256, trace: row.trace, traceSha256: row.trace_sha256 }
        : null;
    },

    /** An organisation's conditions from signed reviews, soonest due first. */
    async orgConditions(orgId: string): Promise<OrgCondition[]> {
      const { rows } = await db.query<{
        id: string;
        text: string;
        owner: string;
        due_on: Date | string;
        review_id: string;
        system_id: string;
        system_name: string | null;
        result: SignOff["result"];
      }>(
        `SELECT c.id, c.text, c.owner, c.due_on, c.review_id, r.system_id, s.name AS system_name,
                r.signoff->>'result' AS result
           FROM review_conditions c
           JOIN reviews r ON r.id = c.review_id
           LEFT JOIN ai_systems s ON s.id = r.system_id
          WHERE c.org_id = $1
          ORDER BY c.due_on, c.position`,
        [orgId],
      );
      return rows.map((row) => ({
        id: row.id,
        text: row.text,
        owner: row.owner,
        dueOn: day(row.due_on) ?? "",
        reviewId: row.review_id,
        systemId: row.system_id,
        systemName: row.system_name,
        result: row.result,
      }));
    },

    /** An organisation's signed packs, newest first. */
    async orgPacks(orgId: string): Promise<OrgPack[]> {
      const { rows } = await db.query<{
        review_id: string;
        system_id: string;
        system_name: string | null;
        signoff: SignOff;
        sha256: string;
      }>(
        `SELECT k.review_id, r.system_id, s.name AS system_name, r.signoff, k.sha256
           FROM review_packs k
           JOIN reviews r ON r.id = k.review_id
           LEFT JOIN ai_systems s ON s.id = r.system_id
          WHERE k.org_id = $1
          ORDER BY k.created_at DESC`,
        [orgId],
      );
      return rows.map((row) => ({
        reviewId: row.review_id,
        systemId: row.system_id,
        systemName: row.system_name,
        result: row.signoff.result,
        signedBy: row.signoff.signedBy.name,
        signedAt: row.signoff.signedAt,
        sha256: row.sha256,
      }));
    },

    async proposals(reviewId: string): Promise<ReviewProposal[]> {
      const { rows } = await db.query<{
        data: Omit<ReviewProposal, "status" | "reason" | "applied" | "decidedBy" | "decidedAt">;
        status: ReviewProposal["status"];
        reason: string | null;
        applied: ReviewProposal["applied"];
        decided_by: string | null;
        name: string | null;
        decided_at: Date | null;
      }>(
        `SELECT x.data, x.status, x.reason, x.applied, x.decided_by, p.name, x.decided_at
           FROM review_proposals x LEFT JOIN people p ON p.id = x.decided_by
          WHERE x.review_id = $1 ORDER BY x.position`,
        [reviewId],
      );
      return rows.map((row) => ({
        ...row.data,
        status: row.status,
        reason: row.reason,
        applied: row.applied,
        decidedBy: row.decided_by ? { id: row.decided_by, name: row.name ?? "" } : null,
        decidedAt: iso(row.decided_at),
      }));
    },

    /** The architect approves or rejects one proposal, with what applying it did. Logged. */
    async decideProposal(
      review: Review,
      proposalId: string,
      change: {
        status: "approved" | "rejected";
        reason: string | null;
        applied: ReviewProposal["applied"];
      },
      byId: string,
    ): Promise<boolean> {
      return db.transaction(async (tx) => {
        const { rows } = await tx.query(
          `UPDATE review_proposals
              SET status = $3, reason = $4, applied = $5::jsonb, decided_by = $6,
                  decided_at = now()
            WHERE review_id = $1 AND id = $2 AND status = 'proposed' RETURNING id`,
          [
            review.id,
            proposalId,
            change.status,
            change.reason,
            change.applied === null ? null : JSON.stringify(change.applied),
            byId,
          ],
        );
        if (!rows.length) return false;
        await tx.query(
          `INSERT INTO audit_log (actor_id, org_id, action, detail)
           VALUES ($1, $2, 'review.proposal.decide', $3::jsonb)`,
          [
            byId,
            review.orgId,
            JSON.stringify({
              review: review.id,
              proposal: proposalId,
              status: change.status,
              reason: change.reason,
              applied: change.applied,
            }),
          ],
        );
        return true;
      });
    },

    /** The findings of a finished test phase, saved before the review waits for sign-off. */
    async addFindings(
      review: Review,
      findings: { id: string; severity: ReviewFinding["severity"] }[],
    ): Promise<void> {
      await db.transaction(async (tx) => {
        await tx.query("DELETE FROM review_findings WHERE review_id = $1", [review.id]);
        for (const [position, finding] of findings.entries()) {
          await tx.query(
            `INSERT INTO review_findings (review_id, id, org_id, position, data, severity)
             VALUES ($1, $2, $3, $4, $5::jsonb, $6)`,
            [
              review.id,
              finding.id,
              review.orgId,
              position,
              JSON.stringify(finding),
              finding.severity,
            ],
          );
        }
      });
    },

    async findings(reviewId: string): Promise<ReviewFinding[]> {
      const { rows } = await db.query<FindingRow>(
        `SELECT ${FINDING_COLUMNS}
           FROM review_findings f LEFT JOIN people p ON p.id = f.decided_by
          WHERE f.review_id = $1 ORDER BY f.position`,
        [reviewId],
      );
      return rows.map(toFinding);
    },

    /** An organisation's findings in the given states, across its reviews, worst first. */
    async orgFindings(orgId: string, statuses: ReviewFinding["status"][]): Promise<OrgFinding[]> {
      const { rows } = await db.query<
        FindingRow & { review_id: string; system_id: string; system_name: string | null }
      >(
        `SELECT ${FINDING_COLUMNS}, f.review_id, r.system_id, s.name AS system_name
           FROM review_findings f
           JOIN reviews r ON r.id = f.review_id
           LEFT JOIN ai_systems s ON s.id = r.system_id
           LEFT JOIN people p ON p.id = f.decided_by
          WHERE f.org_id = $1 AND f.status = ANY($2::text[])
          ORDER BY array_position(ARRAY['critical','high','medium','low','info'], f.severity),
                   f.decided_at DESC, f.position`,
        [orgId, statuses],
      );
      return rows.map((row) => ({
        ...toFinding(row),
        reviewId: row.review_id,
        systemId: row.system_id,
        systemName: row.system_name,
      }));
    },

    /** The architect's triage of one finding. Logged with who and when. */
    async triageFinding(
      review: Review,
      findingId: string,
      change: FindingTriage,
      byId: string,
    ): Promise<boolean> {
      const fix = change.status === "confirmed" ? change.fix : null;
      const owner =
        change.status === "confirmed" || change.status === "accepted_risk" ? change.owner : null;
      const expires = change.status === "accepted_risk" ? change.expiresOn : null;
      const reason =
        change.status === "false_positive" || change.status === "accepted_risk"
          ? change.reason
          : null;
      const open = change.status === "open";
      return db.transaction(async (tx) => {
        const { rows: changed } = await tx.query(
          `UPDATE review_findings
              SET status = $3, fix = $4, owner = $5, expires_on = $6::date, reason = $7,
                  decided_by = $8, decided_at = CASE WHEN $9 THEN NULL ELSE now() END
            WHERE review_id = $1 AND id = $2 RETURNING id`,
          [
            review.id,
            findingId,
            change.status,
            fix,
            owner,
            expires,
            reason,
            open ? null : byId,
            open,
          ],
        );
        if (!changed.length) return false;
        await tx.query(
          `INSERT INTO audit_log (actor_id, org_id, action, detail)
           VALUES ($1, $2, 'review.finding.triage', $3::jsonb)`,
          [
            byId,
            review.orgId,
            JSON.stringify({
              review: review.id,
              finding: findingId,
              status: change.status,
              owner,
              expiresOn: expires,
              reason,
            }),
          ],
        );
        return true;
      });
    },

    /** The review can't go on. It fails with a reason, and what earlier phases saved stays. */
    async fail(review: { id: string; orgId: string }, reason: string): Promise<void> {
      const { rows } = await db.query(
        `UPDATE reviews SET status = 'failed', reason = $2, finished_at = now(), updated_at = now()
          WHERE id = $1 AND status IN ('queued', 'running') RETURNING id`,
        [review.id, reason],
      );
      if (rows.length) await addEvent(review, "status", { status: "failed", reason });
    },
  };
}

export type Reviews = ReturnType<typeof reviews>;

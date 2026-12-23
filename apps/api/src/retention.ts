import type { Db } from "./db.ts";
import type { FileStore } from "./files.ts";
import { forgetOld } from "./limits.ts";
import { failureOf, log } from "./log.ts";

// How long uploaded designs are kept. Once a version is older than the organisation's limit, its
// text and its files go. Its fingerprint, the findings, the signed record and the evidence pack
// stay as they are. What people wrote to each other on it goes as well. Nothing goes while its design is being reviewed, and the database refuses it
// too (034_limits_and_deletion.sql). With no limit set, everything is kept.

export const KEEP_DAYS = { least: 30, most: 3650 } as const;

const JOB = "delete-design-text";
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

export interface Retention {
  /** Days, or null for good. */
  days: number | null;
  /** How many versions would go tonight, for a person about to save a limit. */
  due: number;
}

// Counted from the day it was last decided, or from when it was sent in if it never was.
const DUE = `
  SELECT v.design_id, v.version, v.sha256
    FROM design_versions v
    LEFT JOIN design_reviews r ON r.design_id = v.design_id AND r.design_version = v.version
    LEFT JOIN decision_records k ON k.review_id = r.id
   WHERE v.org_id = $1 AND v.text_deleted_at IS NULL AND NOT design_is_open(v.design_id)
     AND GREATEST(v.submitted_at, k.decided_at) < now() - make_interval(days => $2)`;

export function retention(db: Db) {
  return {
    async get(orgId: string, asIf?: number): Promise<Retention> {
      const { rows } = await db.query<{ days: number | null }>(
        "SELECT keep_designs_days AS days FROM organisations WHERE id = $1",
        [orgId],
      );
      const days = rows[0]?.days ?? null;
      const limit = asIf ?? days;
      const due = limit === null ? [] : (await db.query(DUE, [orgId, limit])).rows;
      return { days, due: due.length };
    },

    set: (orgId: string, days: number | null, byId: string): Promise<void> =>
      db.transaction(async (tx) => {
        const { rows } = await tx.query<{ days: number | null }>(
          "SELECT keep_designs_days AS days FROM organisations WHERE id = $1 FOR UPDATE",
          [orgId],
        );
        const from = rows[0]?.days ?? null;
        if (from === days) return;
        await tx.query("UPDATE organisations SET keep_designs_days = $2 WHERE id = $1", [
          orgId,
          days,
        ]);
        await tx.query(
          `INSERT INTO audit_log (actor_id, org_id, action, detail)
           VALUES ($1, $2, 'workspace.retention', $3::jsonb)`,
          [byId, orgId, JSON.stringify({ from, to: days })],
        );
      }),
  };
}

/** Clears the text of every version that's due, and of what the agents worked from. */
async function deleteText(tx: Db): Promise<number> {
  const { rows: orgs } = await tx.query<{ id: string; days: number }>(
    "SELECT id, keep_designs_days AS days FROM organisations WHERE keep_designs_days IS NOT NULL",
  );
  let gone = 0;
  for (const { id: orgId, days } of orgs) {
    // A draft nobody has touched for that long was never sent, so all of it goes.
    await tx.query(
      `DELETE FROM solution_drafts
        WHERE org_id = $1 AND updated_at < now() - make_interval(days => $2)`,
      [orgId, days],
    );
    const { rows } = await tx.query<{ design_id: string; version: number; sha256: string }>(DUE, [
      orgId,
      days,
    ]);
    for (const { design_id, version, sha256 } of rows) {
      // Held, so nobody can send a new version in between.
      await tx.query("SELECT 1 FROM designs WHERE id = $1 FOR UPDATE", [design_id]);
      const { rows: cleared } = await tx.query(
        `UPDATE design_versions SET body = '', parts = '{}', steering = '[]', text_deleted_at = now()
          WHERE design_id = $1 AND version = $2 AND text_deleted_at IS NULL
            AND NOT design_is_open($1) RETURNING version`,
        [design_id, version],
      );
      if (!cleared.length) continue;
      // The agents' saved steps quote it. The review is over, so nothing carries on from them.
      await tx.query(
        `DELETE FROM job_steps WHERE job_id IN (
           SELECT j.id FROM jobs j JOIN design_reviews r ON r.id::text = j.ref
            WHERE j.kind = 'design-review' AND r.design_id = $1 AND r.design_version = $2
           UNION ALL
           SELECT j.id FROM jobs j JOIN threat_models t ON t.id = j.ref
            WHERE j.kind = 'threat-model' AND t.design_id = $1 AND t.design_version = $2)`,
        [design_id, version],
      );
      await tx.query(
        `INSERT INTO audit_log (actor_id, org_id, action, detail)
         VALUES (NULL, $1, 'design.text-deleted', $2::jsonb)`,
        [orgId, JSON.stringify({ design: design_id, version, sha256, days })],
      );
      // A comment on those words keeps what people said, and loses the design's own words.
      await tx.query(
        `UPDATE design_comments SET heading = '', quote = NULL, before_words = '', after_words = '',
                words_deleted = true WHERE design_id = $1 AND version = $2`,
        [design_id, version],
      );
      gone++;
    }
  }
  return gone;
}

/**
 * Messages people wrote on a design go too, each once it's as old as the organisation keeps designs.
 * They're counted from the day they were written, because people still write on a signed design.
 */
async function deleteMessages(tx: Db): Promise<void> {
  const { rows } = await tx.query<{ org_id: string; design_id: string; days: number; n: number }>(
    `WITH gone AS (
       DELETE FROM design_messages m USING organisations o
        WHERE o.id = m.org_id AND NOT design_is_open(m.design_id)
          AND m.written_at < now() - make_interval(days => o.keep_designs_days)
       RETURNING m.org_id, m.design_id, o.keep_designs_days AS days)
     SELECT org_id, design_id, days, count(*)::int AS n FROM gone GROUP BY org_id, design_id, days`,
  );
  for (const { org_id, design_id, days, n } of rows) {
    await tx.query(
      `INSERT INTO audit_log (actor_id, org_id, action, detail)
       VALUES (NULL, $1, 'design.messages-deleted', $2::jsonb)`,
      [org_id, JSON.stringify({ design: design_id, messages: n, days })],
    );
  }
}

/** Comments go the same way, each once everything said in it is that old. */
async function deleteComments(tx: Db): Promise<void> {
  const { rows } = await tx.query<{ org_id: string; design_id: string; days: number; n: number }>(
    `WITH gone AS (
       DELETE FROM design_comments c USING organisations o
        WHERE o.id = c.org_id AND NOT design_is_open(c.design_id) AND o.keep_designs_days IS NOT NULL
          AND NOT EXISTS (SELECT 1 FROM comment_notes n WHERE n.comment_id = c.id
                AND n.written_at >= now() - make_interval(days => o.keep_designs_days))
       RETURNING c.org_id, c.design_id, o.keep_designs_days AS days)
     SELECT org_id, design_id, days, count(*)::int AS n FROM gone GROUP BY org_id, design_id, days`,
  );
  for (const { org_id, design_id, days, n } of rows) {
    await tx.query(
      `INSERT INTO audit_log (actor_id, org_id, action, detail)
       VALUES (NULL, $1, 'design.comments-deleted', $2::jsonb)`,
      [org_id, JSON.stringify({ design: design_id, comments: n, days })],
    );
  }
}

/**
 * Removes files that no version with its text names. It looks at what's there each time, so a run
 * that stopped halfway is finished by the next. A file from the last day may belong to a design
 * that's still being sent in, so it's left.
 */
async function sweepFiles(db: Db, files: FileStore): Promise<void> {
  const { rows: orgs } = await db.query<{ id: string }>(
    "SELECT id FROM organisations WHERE keep_designs_days IS NOT NULL",
  );
  for (const { id: orgId } of orgs) {
    const before = new Date(Date.now() - DAY_MS);
    const old = await files.olderThan(orgId, before);
    if (!old.length) continue;
    const { rows } = await db.query<{ sha256: string }>(
      `SELECT DISTINCT f.sha256 FROM design_files f
         JOIN design_versions v ON v.design_id = f.design_id AND v.version = f.version
        WHERE v.org_id = $1 AND v.text_deleted_at IS NULL AND f.sha256 = ANY($2::text[])
       UNION
       SELECT file->>'sha256' FROM solution_drafts d, jsonb_array_elements(d.files) file
        WHERE d.org_id = $1`,
      [orgId, old],
    );
    const kept = new Set(rows.map((row) => row.sha256));
    for (const sha256 of old) if (!kept.has(sha256)) await files.remove(orgId, sha256, before);
  }
}

/**
 * The day's clearing out. Whichever server gets here first does it: the other waits for that
 * transaction, then finds the day is done. Says how many versions went, or null when it was done.
 */
export async function runDaily(db: Db, files: FileStore): Promise<number | null> {
  const gone = await db.transaction(async (tx) => {
    const { rows } = await tx.query(
      `UPDATE daily_jobs SET ran_on = current_date
        WHERE name = $1 AND ran_on IS DISTINCT FROM current_date RETURNING name`,
      [JOB],
    );
    if (!rows.length) return null;
    await deleteMessages(tx);
    await deleteComments(tx);
    return deleteText(tx);
  });
  if (gone === null) return null;
  await sweepFiles(db, files);
  await forgetOld(db);
  await db.query("DELETE FROM ended_sessions WHERE until < now()");
  return gone;
}

/** Looks once an hour whether today's is still to do. Call the answer to stop. */
export function everyDay(db: Db, files: FileStore): () => void {
  const look = () => {
    runDaily(db, files).then(
      (gone) => {
        if (gone) log("designs-text-deleted", { count: gone });
      },
      (error: unknown) => {
        log("daily-clear-out-failed", failureOf(error));
      },
    );
  };
  look();
  const timer = setInterval(look, HOUR_MS);
  timer.unref();
  return () => {
    clearInterval(timer);
  };
}

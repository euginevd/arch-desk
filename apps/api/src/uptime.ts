import type { Db } from "./db.ts";

// Uptime, from a row for each minute in which a part of the app could reach the database. The
// server and the engine each write their own. A minute with no row counts as down. It can't see
// what's in front of the server: a broken network, web app or sign-in still counts as up here.

export type Part = "server" | "engine";

/** Days the figure covers, and days the rows are kept. */
export const UPTIME_DAYS = 30;
const KEPT_DAYS = 40;
/** Less than a day of minutes says nothing about how reliable it is. */
const ENOUGH_MINUTES = 24 * 60;

/** Says a part is up this minute. Several servers, or several calls, leave one row. */
export async function beat(db: Db, part: Part): Promise<void> {
  const { rows } = await db.query(
    `INSERT INTO heartbeats (part, minute) VALUES ($1, date_trunc('minute', now()))
     ON CONFLICT DO NOTHING RETURNING minute`,
    [part],
  );
  if (!rows.length) return;
  await db.query("DELETE FROM heartbeats WHERE minute < now() - $1 * interval '1 day'", [
    KEPT_DAYS,
  ]);
}

export interface Uptime {
  /** Rounded down, so it's 100 only when no minute is missing. Null: not enough minutes yet. */
  percent: number | null;
  /** Where the count starts: 30 days ago, or the first minute on record. Null: none yet. */
  since: string | null;
}

export async function uptime(db: Db, part: Part): Promise<Uptime> {
  // This minute isn't over, so it doesn't count either way.
  const { rows } = await db.query<{ since: Date | null; up: number; minutes: number | null }>(
    `WITH span AS (
       SELECT greatest(min(minute), date_trunc('minute', now()) - $2 * interval '1 day') AS since,
              date_trunc('minute', now()) AS until
         FROM heartbeats WHERE part = $1 HAVING count(*) > 0)
     SELECT s.since, (extract(epoch FROM s.until - s.since) / 60)::int AS minutes,
            (SELECT count(*)::int FROM heartbeats h
              WHERE h.part = $1 AND h.minute >= s.since AND h.minute < s.until) AS up
       FROM span s`,
    [part, UPTIME_DAYS],
  );
  const row = rows[0];
  if (!row?.since) return { percent: null, since: null };
  const minutes = row.minutes ?? 0;
  return {
    percent: minutes >= ENOUGH_MINUTES ? Math.floor((row.up / minutes) * 1000) / 10 : null,
    since: new Date(row.since).toISOString(),
  };
}

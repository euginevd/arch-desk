import type { Db } from "./db.ts";

// Sign-ins that failed, counted for the alert. Every way to sign in records its own here. Who it
// was goes in the audit log, when anyone can tell.

const KEPT_DAYS = 30;

/** Records one failed sign-in. orgId is null when nobody can tell whose it was. */
export async function recordSignInFailure(
  db: Db,
  failure: { orgId: string | null; method: string },
): Promise<void> {
  await db.query("INSERT INTO sign_in_failures (org_id, method) VALUES ($1, $2)", [
    failure.orgId,
    failure.method,
  ]);
}

/**
 * Failed sign-ins since then. One that nobody could place counts for every organisation here,
 * because an unknown passkey tried again and again is what a break-in looks like.
 */
export async function countFailedSignIns(db: Db, orgId: string, since: Date): Promise<number> {
  const { rows } = await db.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM sign_in_failures
      WHERE at >= $2 AND (org_id = $1 OR org_id IS NULL)`,
    [orgId, since],
  );
  return rows[0]?.n ?? 0;
}

export async function forgetOldFailures(db: Db): Promise<void> {
  await db.query("DELETE FROM sign_in_failures WHERE at < now() - $1 * interval '1 day'", [
    KEPT_DAYS,
  ]);
}

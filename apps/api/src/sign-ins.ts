import type { Db } from "./db.ts";

// Every sign-in that worked or was refused, whichever way the person came in. They all go through
// here, so the log has one shape for them and failures can be counted.

export type SignInMethod = "passkey" | "work-login";

interface Who {
  orgId: string | null;
  /** The person, when we know who it was. */
  personId: string | null;
  method: SignInMethod;
}

const REFUSED = "auth.sign_in.refused";

async function log(db: Db, action: string, who: Who, detail: Record<string, unknown>) {
  await db.query(
    "INSERT INTO audit_log (actor_id, org_id, action, detail) VALUES ($1, $2, $3, $4::jsonb)",
    [who.personId, who.orgId, action, JSON.stringify({ method: who.method, ...detail })],
  );
}

export const logSignIn = (db: Db, who: Who, detail: Record<string, unknown> = {}) =>
  log(db, "auth.sign_in", who, detail);

/** `why` is a short code, never anything the browser or the provider sent. */
export const logRefusal = (db: Db, who: Who, why: string, detail: Record<string, unknown> = {}) =>
  log(db, REFUSED, who, { why, ...detail });

/** How many sign-ins were refused in the last so many minutes, by a passkey or a work login. */
export async function failedSignIns(db: Db, minutes: number): Promise<number> {
  const { rows } = await db.query<{ count: number }>(
    `SELECT count(*)::int AS count FROM audit_log
      WHERE action = '${REFUSED}' AND at > now() - make_interval(mins => $1)`,
    [minutes],
  );
  return rows[0]?.count ?? 0;
}

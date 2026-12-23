import type { Db } from "./db.ts";
import { recordSignInFailure } from "./sign-in-failures.ts";

// Every sign-in that worked or was refused, whichever way the person came in. They all go through
// here, so the log has one shape for them and failures can be counted.

export type SignInMethod = "passkey" | "work-login";

interface Who {
  orgId: string | null;
  /** The person, when we know who it was. */
  personId: string | null;
  method: SignInMethod;
}

async function log(db: Db, action: string, who: Who, detail: Record<string, unknown>) {
  await db.query(
    "INSERT INTO audit_log (actor_id, org_id, action, detail) VALUES ($1, $2, $3, $4::jsonb)",
    [who.personId, who.orgId, action, JSON.stringify({ method: who.method, ...detail })],
  );
}

export const logSignIn = (db: Db, who: Who, detail: Record<string, unknown> = {}) =>
  log(db, "auth.sign_in", who, detail);

/** `why` is a short code, never anything the browser or the provider sent. */
export async function logRefusal(
  db: Db,
  who: Who,
  why: string,
  detail: Record<string, unknown> = {},
) {
  await log(db, "auth.sign_in.refused", who, { why, ...detail });
  await recordSignInFailure(db, { orgId: who.orgId, method: who.method });
}

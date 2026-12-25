import { createHash, randomUUID } from "node:crypto";
import { jwtVerify, SignJWT } from "jose";
import { z } from "zod";
import { type Audience, WORK } from "./audiences.ts";
import type { Config } from "./config.ts";
import type { Db } from "./db.ts";

// A session is a short-lived token signed with the server's key, kept in an HttpOnly
// cookie so page scripts can't read it. It names the person only: who they are and what they
// can open is read from the database on every request, so a change applies at once.
const ISSUER = "arcvault-desk";

const ClaimsSchema = z.object({
  sub: z.string().min(1),
  iat: z.number(),
  proved: z.number().optional(),
  context: z.string().optional(),
});

const encoder = new TextEncoder();

/**
 * `provedAt` is when they last proved who they are (Unix seconds), when that isn't now. Single
 * sign-on can let someone in on a sign-in from this morning, which isn't recent enough to sign with.
 * `context` is the authentication context they met on the way, when signing asks for one.
 */
export async function signSession(
  personId: string,
  audience: Audience,
  config: Config,
  provedAt?: number,
  context?: string,
): Promise<string> {
  return new SignJWT({
    ...(provedAt === undefined ? {} : { proved: provedAt }),
    ...(context === undefined ? {} : { context }),
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer(ISSUER)
    .setAudience(audience.id)
    .setSubject(personId)
    .setJti(randomUUID())
    .setIssuedAt()
    .setExpirationTime(`${String(audience.ttl)}s`)
    .sign(encoder.encode(audience.key(config)));
}

/** The person id a token names, or null when it's missing, expired, tampered or for something else. */
export async function readSession(
  token: string | undefined,
  audience: Audience,
  config: Config,
): Promise<string | null> {
  return (await readSessionClaims(token, audience, config))?.personId ?? null;
}

/** The person a token names and when they proved who they are (Unix seconds), or null. */
export async function readSessionClaims(
  token: string | undefined,
  audience: Audience,
  config: Config,
): Promise<{ personId: string; signedInAt: number; context: string | null } | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, encoder.encode(audience.key(config)), {
      issuer: ISSUER,
      audience: audience.id,
      algorithms: ["HS256"],
    });
    const claims = ClaimsSchema.parse(payload);
    return {
      personId: claims.sub,
      signedInAt: claims.proved ?? claims.iat,
      context: claims.context ?? null,
    };
  } catch {
    return null;
  }
}

// Of the part that's signed. The signature itself can be written more than one way.
const fingerprint = (token: string) =>
  createHash("sha256")
    .update(token.slice(0, Math.max(0, token.lastIndexOf("."))))
    .digest("hex");

/** Ends one session, for good. The person's others, on other devices, carry on. */
export async function endSession(db: Db, token: string | undefined, config: Config): Promise<void> {
  const claims = await readSessionClaims(token, WORK, config);
  if (!token || !claims) return;
  await db.query(
    `INSERT INTO ended_sessions (sha256, until) VALUES ($1, to_timestamp($2))
     ON CONFLICT DO NOTHING`,
    [fingerprint(token), claims.signedInAt + WORK.ttl],
  );
}

/** Whether someone signed out of this session, or had their sign-in reset after it began. */
export async function hasEnded(
  db: Db,
  token: string | undefined,
  { personId, signedInAt }: { personId: string; signedInAt: number },
): Promise<boolean> {
  const { rows } = await db.query(
    `SELECT 1 FROM ended_sessions WHERE sha256 = $1
     UNION ALL SELECT 1 FROM people WHERE id = $2 AND sessions_from > to_timestamp($3)`,
    [fingerprint(token ?? ""), personId, signedInAt],
  );
  return rows.length > 0;
}

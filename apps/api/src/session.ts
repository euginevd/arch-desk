import { jwtVerify, SignJWT } from "jose";
import { z } from "zod";
import type { Audience } from "./audiences.js";
import type { Config } from "./config.js";

// A session is a short-lived token signed with the audience's own key, kept in an HttpOnly
// cookie so page scripts can't read it. It names the person only: who they are and what they
// can open is read from the database on every request, so a change applies at once.
const ISSUER = "arcvault-desk";

const ClaimsSchema = z.object({ sub: z.string().min(1), iat: z.number() });

const encoder = new TextEncoder();

export async function signSession(
  personId: string,
  audience: Audience,
  config: Config,
): Promise<string> {
  return new SignJWT({})
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer(ISSUER)
    .setAudience(audience.id)
    .setSubject(personId)
    .setIssuedAt()
    .setExpirationTime(`${String(audience.ttl)}s`)
    .sign(encoder.encode(audience.key(config)));
}

/** The person id a token names, or null when it's missing, expired, tampered or for another audience. */
export async function readSession(
  token: string | undefined,
  audience: Audience,
  config: Config,
): Promise<string | null> {
  return (await readSessionClaims(token, audience, config))?.personId ?? null;
}

/** The person a token names and when they signed in (Unix seconds), or null. */
export async function readSessionClaims(
  token: string | undefined,
  audience: Audience,
  config: Config,
): Promise<{ personId: string; signedInAt: number } | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, encoder.encode(audience.key(config)), {
      issuer: ISSUER,
      audience: audience.id,
      algorithms: ["HS256"],
    });
    const claims = ClaimsSchema.parse(payload);
    return { personId: claims.sub, signedInAt: claims.iat };
  } catch {
    return null;
  }
}

import { jwtVerify, SignJWT } from "jose";
import { z } from "zod";
import type { Person } from "./accounts.js";
import type { Audience } from "./audiences.js";
import type { Config } from "./config.js";

// A session is a short-lived token signed with the audience's own key, kept in an HttpOnly
// cookie so page scripts can't read it.
const ISSUER = "arcvault-desk";

const ClaimsSchema = z.object({
  sub: z.string(),
  name: z.string(),
  email: z.string(),
  architect: z.boolean(),
  memberships: z.array(
    z.object({ orgId: z.string(), role: z.enum(["customer_admin", "customer_member"]) }),
  ),
});

const encoder = new TextEncoder();

export async function signSession(
  person: Person,
  audience: Audience,
  config: Config,
): Promise<string> {
  return new SignJWT({
    name: person.name,
    email: person.email,
    architect: person.architect,
    memberships: person.memberships,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer(ISSUER)
    .setAudience(audience.id)
    .setSubject(person.id)
    .setIssuedAt()
    .setExpirationTime(`${String(audience.ttl)}s`)
    .sign(encoder.encode(audience.key(config)));
}

/** The person a token names, or null when it's missing, expired, tampered or for another audience. */
export async function readSession(
  token: string | undefined,
  audience: Audience,
  config: Config,
): Promise<Person | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, encoder.encode(audience.key(config)), {
      issuer: ISSUER,
      audience: audience.id,
      algorithms: ["HS256"],
    });
    const claims = ClaimsSchema.parse(payload);
    return {
      id: claims.sub,
      name: claims.name,
      email: claims.email,
      architect: claims.architect,
      memberships: claims.memberships,
    };
  } catch {
    return null;
  }
}

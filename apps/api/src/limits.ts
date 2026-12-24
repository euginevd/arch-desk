import { createHash } from "node:crypto";
import { isIP } from "node:net";
import { getConnInfo } from "@hono/node-server/conninfo";
import type { Context } from "hono";
import type { Db } from "./db.ts";

// How much one person, and everyone together, can ask for in a while. The counts are in the
// database, so two servers share them. Every number is here and nowhere else.

const MINUTE = 60;
const HOUR = 60 * MINUTE;

interface Limit {
  /** For one person, or one address when nobody has signed in yet. */
  each: number;
  /** For everyone together. */
  all: number;
  seconds: number;
  /** What there's been too much of, to say so. */
  says: string;
}

export const LIMITS = {
  /** Reviews started, of either kind. Each one costs money. */
  reviews: { each: 20, all: 200, seconds: HOUR, says: "reviews started" },
  /** Designs, saved reviews and logos sent. Each one is read and kept. */
  uploads: { each: 60, all: 600, seconds: HOUR, says: "files sent" },
  /** Searches inside designs. Each one opens every design the person can, so it takes some work. */
  searches: { each: 120, all: 1200, seconds: 10 * MINUTE, says: "searches" },
  /** What Desk is asked to write in a solution design. Each one is a call to a model. */
  drafts: { each: 60, all: 1000, seconds: HOUR, says: "answers sent to the desk" },
  /** Messages people write to each other on a design. */
  messages: { each: 60, all: 1200, seconds: HOUR, says: "messages sent" },
  /**
   * Every step of signing in, or of adding a first passkey. One sign-in takes two. A whole office can
   * share one address, and a passkey can't be guessed, so there's room for a busy morning.
   */
  "sign-ins": { each: 100, all: 5000, seconds: 10 * MINUTE, says: "tries to sign in" },
} as const satisfies Record<string, Limit>;

export type LimitName = keyof typeof LIMITS;

const EVERYONE = "*";

/** How long until there's room again, in words. */
export function inAWhile(seconds: number): string {
  const minutes = Math.ceil(seconds / 60);
  return minutes <= 1 ? "in a minute" : `in ${String(minutes)} minutes`;
}

/** Too many in too short a time. It's a 429, with a Retry-After. */
export class LimitReached extends Error {
  readonly retryAfter: number;
  constructor(name: LimitName, everyone: boolean, retryAfter: number) {
    const { says } = LIMITS[name];
    super(
      `${everyone ? "arch-desk has had" : "You've had"} too many ${says} for now. Try again ${inAWhile(retryAfter)}.`,
    );
    this.retryAfter = retryAfter;
  }
}

/** Counts one, or throws LimitReached and counts nothing. */
export async function spend(db: Db, name: LimitName, who: string): Promise<void> {
  const limit = LIMITS[name];
  // In its own transaction, and everyone's count comes last, so that row is held only briefly.
  await db.transaction(async (tx) => {
    for (const [key, most] of [
      [who, limit.each],
      [EVERYONE, limit.all],
    ] as const) {
      const { rows } = await tx.query(
        `INSERT INTO limit_counts AS l (name, who, count) VALUES ($1, $2, 1)
         ON CONFLICT (name, who) DO UPDATE
           SET count = CASE WHEN l.started_at <= now() - make_interval(secs => $3) THEN 1
                            ELSE l.count + 1 END,
               started_at = CASE WHEN l.started_at <= now() - make_interval(secs => $3) THEN now()
                                 ELSE l.started_at END
           WHERE l.started_at <= now() - make_interval(secs => $3) OR l.count < $4
         RETURNING count`,
        [name, key, limit.seconds, most],
      );
      if (rows.length) continue;
      const { rows: held } = await tx.query<{ left: number }>(
        `SELECT ceil(extract(epoch FROM started_at + make_interval(secs => $3) - now()))::int AS left
           FROM limit_counts WHERE name = $1 AND who = $2`,
        [name, key, limit.seconds],
      );
      throw new LimitReached(name, key === EVERYONE, Math.max(1, held[0]?.left ?? limit.seconds));
    }
  });
}

/** Counts from more than a day ago say nothing now. */
export const forgetOld = (db: Db) =>
  db.query("DELETE FROM limit_counts WHERE started_at < now() - interval '1 day'");

/** The caller's address. Only our own proxies are believed, and each adds one at the end. */
export function callerAddress(c: Context, proxies: number): string {
  if (proxies > 0) {
    const passed = (c.req.header("X-Forwarded-For") ?? "").split(",").map((each) => each.trim());
    const found = passed.at(-proxies);
    if (found && isIP(found)) return found;
  }
  try {
    return getConnInfo(c).remote.address ?? "unknown";
  } catch {
    // A test calls the app with no connection behind it.
    return "unknown";
  }
}

/**
 * The name an address is counted under: a fingerprint, so the database holds no addresses. A home
 * or an office gets a whole /64 of IPv6, so that counts as one.
 */
export function addressKey(address: string, key: string): string {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address)?.[1] ?? address;
  const place = isIP(mapped) === 6 ? firstHalf(mapped) : mapped;
  return `at:${createHash("sha256").update(`arch-desk/limit/v1:${key}:${place}`).digest("hex").slice(0, 32)}`;
}

function firstHalf(address: string): string {
  const [head = "", tail] = address.split("::");
  const [start, end] = [head, tail ?? ""].map((part) => (part ? part.split(":") : []));
  const gap = Array<string>(Math.max(0, 8 - (start?.length ?? 0) - (end?.length ?? 0))).fill("0");
  return [...(start ?? []), ...gap, ...(end ?? [])]
    .slice(0, 4)
    .map((part) => parseInt(part, 16).toString(16))
    .join(":");
}

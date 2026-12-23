// A limit for each person and for the whole app (docs/security.md 3), counted in the database.
import { Hono } from "hono";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "./db.ts";
import {
  addressKey,
  callerAddress,
  forgetOld,
  inAWhile,
  LimitReached,
  LIMITS,
  spend,
} from "./limits.ts";
import { testDb } from "./testing.ts";

let db: Db;
beforeEach(async () => {
  db = await testDb();
});
afterEach(() => db.close());

const reached = (who: string) =>
  spend(db, "reviews", who).then(
    () => null,
    (error: unknown) => {
      if (error instanceof LimitReached) return error;
      throw error;
    },
  );
const counts = async () =>
  Object.fromEntries(
    (
      await db.query<{ who: string; count: number }>("SELECT who, count FROM limit_counts")
    ).rows.map(({ who, count }) => [who, count]),
  );
const set = (who: string, count: number) =>
  db.query("INSERT INTO limit_counts (name, who, count) VALUES ('reviews', $1, $2)", [who, count]);

describe("a limit", () => {
  it("stops one person, says when to try again, and leaves everyone else alone", async () => {
    for (let i = 0; i < LIMITS.reviews.each; i++) await spend(db, "reviews", "p-tom");
    const no = await reached("p-tom");
    expect(no?.message).toBe(
      "You've had too many reviews started for now. Try again in 60 minutes.",
    );
    expect(no?.retryAfter).toBeGreaterThan(3590);
    expect(await reached("p-ana")).toBeNull();
    // What was refused isn't counted against the whole app.
    expect((await counts())["*"]).toBe(LIMITS.reviews.each + 1);
  });

  it("stops everyone at the whole app's, and gives the person their one back", async () => {
    await set("*", LIMITS.reviews.all);
    expect((await reached("p-tom"))?.message).toMatch(/^arch-desk has had too many/);
    expect(await counts()).toEqual({ "*": LIMITS.reviews.all });
  });

  it("starts again once its time is up", async () => {
    await set("p-tom", LIMITS.reviews.each);
    expect(await reached("p-tom")).not.toBeNull();
    await db.query("UPDATE limit_counts SET started_at = now() - interval '61 minutes'");
    expect(await reached("p-tom")).toBeNull();
    expect((await counts())["p-tom"]).toBe(1);
  });

  it("holds when many ask at once", async () => {
    const asked = await Promise.all(
      Array.from({ length: LIMITS.reviews.each + 10 }, () => reached("p-tom")),
    );
    expect(asked.filter((each) => each === null)).toHaveLength(LIMITS.reviews.each);
  });

  it("forgets counts from days ago", async () => {
    await set("p-tom", 3);
    await db.query("UPDATE limit_counts SET started_at = now() - interval '2 days'");
    await forgetOld(db);
    expect(await counts()).toEqual({});
  });

  it("gives the wait in words", () => {
    expect([1, 60, 61, 3600].map(inAWhile)).toEqual([
      "in a minute",
      "in a minute",
      "in 2 minutes",
      "in 60 minutes",
    ]);
  });
});

describe("the caller's address", () => {
  const from = async (header: string | null, proxies: number) => {
    const app = new Hono().get("/", (c) => c.text(callerAddress(c, proxies)));
    const headers = new Headers(header === null ? {} : { "X-Forwarded-For": header });
    return (await app.request("/", { headers })).text();
  };

  it("comes from our own proxy, so a caller can't make one up", async () => {
    expect(await from("6.6.6.6, 203.0.113.9", 1)).toBe("203.0.113.9");
    expect(await from("6.6.6.6, 203.0.113.9, 10.0.0.2", 2)).toBe("203.0.113.9");
    expect(await from("203.0.113.9", 0)).toBe("unknown");
    expect(await from("not an address", 1)).toBe("unknown");
    expect(await from(null, 1)).toBe("unknown");
  });

  it("is kept as a fingerprint, with a whole IPv6 network as one", () => {
    const key = (address: string) => addressKey(address, "a key");
    expect(key("203.0.113.9")).toMatch(/^at:[0-9a-f]{32}$/);
    expect(key("2001:db8:1:2::1")).toBe(key("2001:db8:1:2:ffff::9"));
    expect(key("2001:db8:1:2::1")).not.toBe(key("2001:db8:1:3::1"));
    expect(key("::ffff:203.0.113.9")).toBe(key("203.0.113.9"));
    expect(addressKey("203.0.113.9", "another")).not.toBe(key("203.0.113.9"));
  });
});

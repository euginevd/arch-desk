// The architect's real sign-in: a passkey added through a one-time link, then used to sign in.
import { afterEach, describe, expect, it, vi } from "vitest";
import { createApp } from "./app.ts";
import { loadConfig } from "./config.ts";
import { passkeyData } from "./passkeys.ts";
import { softPasskey, testDb } from "./testing.ts";

const ORIGIN = "http://localhost:5173";
const config = loadConfig({
  ENVIRONMENT: "local",
  SESSION_KEY_APP: "a".repeat(64),
  SESSION_KEY_DESK: "d".repeat(64),
  COOKIE_SECURE: "false",
  DATABASE_URL: "postgres://not-used-in-tests",
});

afterEach(() => {
  vi.useRealTimers();
});

async function setUp() {
  const db = await testDb();
  const app = createApp(config, db);
  const keys = passkeyData(db);
  const call = (path: string, body?: unknown, init: { method?: string; cookie?: string } = {}) =>
    app.request(`/api/desk${path}`, {
      method: init.method ?? (body === undefined ? "GET" : "POST"),
      headers: {
        "Content-Type": "application/json",
        Origin: ORIGIN,
        "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 15_0)",
        ...(init.cookie ? { Cookie: init.cookie } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  const cookieOf = (res: Response) => (res.headers.get("set-cookie") ?? "").split(";")[0] ?? "";
  const json = async (res: Response) => (await res.json()) as never;

  /** Adds a passkey through a link for p-alex, the seeded architect. */
  const enrol = async (key = softPasskey(ORIGIN), token?: string) => {
    const link = token ?? (await keys.enrol("p-alex", null)).token;
    const start = await json(await call("/enrol/start", { token: link }));
    const { id, options } = start as {
      id: string;
      options: { challenge: string; rp: { id: string } };
    };
    const res = await call("/enrol/finish", { token: link, id, response: key.create(options) });
    return { res, key, link };
  };
  const signIn = async (key: ReturnType<typeof softPasskey>, opts = {}) => {
    const { id, options } = (await json(await call("/passkey/start", {}))) as {
      id: string;
      options: { challenge: string; rpId: string };
    };
    return call("/passkey/finish", { id, response: key.get(options, opts) });
  };
  const audit = async () =>
    (
      await db.query<{ action: string; actor_id: string | null }>(
        "SELECT action, actor_id FROM audit_log WHERE action LIKE 'auth.%' ORDER BY id",
      )
    ).rows.map((r) => `${r.action} ${r.actor_id ?? "-"}`);
  return { db, call, keys, enrol, signIn, cookieOf, json, audit };
}

describe("passkey sign-in", () => {
  it("adds a passkey through a one-time link, signs in with it, and logs both", async () => {
    const t = await setUp();
    const link = (await t.keys.enrol("p-alex", null)).token;
    expect(await t.json(await t.call("/enrol/check", { token: link }))).toMatchObject({
      name: "Alex Reid",
    });
    const { res, key } = await t.enrol(undefined, link);
    expect(res.status).toBe(200);
    // Adding it signs you in.
    expect((await t.call("/me", undefined, { cookie: t.cookieOf(res) })).status).toBe(200);
    // The link works once.
    expect((await t.call("/enrol/check", { token: link })).status).toBe(404);

    const signed = await t.signIn(key);
    expect(signed.status).toBe(200);
    const me = await t.call("/me", undefined, { cookie: t.cookieOf(signed) });
    expect(await t.json(me)).toMatchObject({ name: "Alex Reid", architect: true });

    const list = (await t.json(
      await t.call("/passkeys", undefined, { cookie: t.cookieOf(signed) }),
    )) as unknown as { label: string; lastUsedAt: string | null }[];
    expect(list).toHaveLength(1);
    expect(list[0]?.label).toMatch(/^Mac, added \d{4}-\d{2}-\d{2}$/);
    expect(list[0]?.lastUsedAt).not.toBeNull();
    expect(await t.audit()).toEqual([
      "auth.enrol.link -",
      "auth.passkey.add p-alex",
      "auth.sign_in p-alex",
    ]);
  });

  it("refuses a passkey it doesn't know, one without user verification, and a replayed answer", async () => {
    const t = await setUp();
    const { key } = await t.enrol();
    expect((await t.signIn(softPasskey(ORIGIN))).status).toBe(401);
    expect((await t.signIn(key, { verified: false })).status).toBe(401);

    const { id, options } = (await t.json(await t.call("/passkey/start", {}))) as {
      id: string;
      options: { challenge: string };
    };
    const answer = key.get(options);
    expect((await t.call("/passkey/finish", { id, response: answer })).status).toBe(200);
    // The same challenge can't be answered twice.
    expect((await t.call("/passkey/finish", { id, response: answer })).status).toBe(400);
    expect((await t.audit()).filter((a) => a.startsWith("auth.sign_in.refused"))).toHaveLength(2);
  });

  it("won't answer a challenge after it expires", async () => {
    const t = await setUp();
    const { key } = await t.enrol();
    const { id, options } = (await t.json(await t.call("/passkey/start", {}))) as {
      id: string;
      options: { challenge: string };
    };
    await t.db.query("UPDATE auth_challenges SET expires_at = now() - interval '1 second'");
    expect((await t.call("/passkey/finish", { id, response: key.get(options) })).status).toBe(400);
  });

  it("refuses an expired link, and a link for someone the desk doesn't admit", async () => {
    const t = await setUp();
    const { token } = await t.keys.enrol("p-alex", null);
    await t.db.query("UPDATE enrolments SET expires_at = now() - interval '1 second'");
    expect((await t.call("/enrol/start", { token })).status).toBe(404);
    // p-priya is a customer admin: the desk won't let her in, so her link doesn't work here.
    const customer = await t.keys.enrol("p-priya", null);
    expect((await t.call("/enrol/check", { token: customer.token })).status).toBe(404);
    expect((await t.call("/enrol/check", { token: "x".repeat(43) })).status).toBe(404);
  });

  it("adds a second passkey from a fresh session, and never removes the last", async () => {
    const t = await setUp();
    const first = await t.enrol();
    const cookie = t.cookieOf(await t.signIn(first.key));
    const link = (await t.json(await t.call("/passkeys/link", {}, { cookie }))) as unknown as {
      token: string;
    };
    const second = await t.enrol(undefined, link.token);
    expect(second.res.status).toBe(200);
    const list = (await t.json(await t.call("/passkeys", undefined, { cookie }))) as unknown as {
      id: string;
    }[];
    expect(list).toHaveLength(2);

    const remove = (id: string) =>
      t.call(`/passkeys/${encodeURIComponent(id)}`, undefined, { method: "DELETE", cookie });
    expect((await remove(first.key.id)).status).toBe(200);
    expect((await remove(second.key.id)).status).toBe(409);
    expect((await t.signIn(first.key)).status).toBe(401);
    expect((await t.signIn(second.key)).status).toBe(200);
  });

  it("needs a sign-in from the last 10 minutes to change passkeys", async () => {
    const t = await setUp();
    const { key } = await t.enrol();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.now() - 20 * 60_000);
    const stale = t.cookieOf(await t.signIn(key));
    vi.useRealTimers();
    const refused = await t.call("/passkeys/link", {}, { cookie: stale });
    expect(refused.status).toBe(401);
    expect(await t.json(refused)).toMatchObject({ reauth: true });
  });

  it("has no passkey routes on the customer side yet", async () => {
    const db = await testDb();
    const app = createApp(config, db);
    const res = await app.request("/api/app/passkey/start", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: ORIGIN },
      body: "{}",
    });
    expect(res.status).toBe(401);
  });
});

import { describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import { APP, DESK } from "./audiences.js";
import { loadConfig } from "./config.js";
import { signSession } from "./session.js";
import { migrate } from "./db.js";
import { seedDemo } from "./seed.js";
import { testDb } from "./testing.js";

const ORIGIN = "http://localhost:5173";
const BASE = {
  ENVIRONMENT: "local",
  SESSION_KEY_APP: "a".repeat(64),
  SESSION_KEY_DESK: "d".repeat(64),
  COOKIE_SECURE: "false",
  DATABASE_URL: "postgres://not-used-in-tests",
};

const config = loadConfig({ ...BASE, LOCAL_SIGN_IN: "true" });
const db = await testDb();
const app = createApp(config, db);

function post(path: string, body?: unknown, headers: Record<string, string> = {}) {
  return app.request(path, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: ORIGIN, ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

/** Signs in a demo account and returns the cookie pair the browser would send back. */
async function signIn(prefix: string, account: string): Promise<string> {
  const response = await post(`${prefix}/test-sign-in`, { account });
  expect(response.status).toBe(200);
  const cookie = response.headers.get("set-cookie") ?? "";
  return cookie.split(";")[0] ?? "";
}

describe("health", () => {
  it("answers without a session", async () => {
    const response = await app.request("/api/health");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
  });
});

describe("demo sign-in", () => {
  it("signs in a customer admin and sets a locked-down cookie for the app routes only", async () => {
    const response = await post("/api/app/test-sign-in", { account: "customer-admin" });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      architect: false,
      memberships: [
        { org: { id: "health-assist" }, role: "customer_admin" },
        { org: { id: "bank-assist" }, role: "customer_member" },
      ],
    });
    const cookie = response.headers.get("set-cookie") ?? "";
    expect(cookie).toMatch(/^av_app_session=/);
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Strict");
    expect(cookie).toContain("Path=/api/app");
  });

  it("lists each side's own demo accounts", async () => {
    const app_ = (await (await app.request("/api/app/test-accounts")).json()) as { key: string }[];
    const desk = (await (await app.request("/api/desk/test-accounts")).json()) as { key: string }[];
    expect(app_.map((each) => each.key)).toEqual(["customer-admin", "customer-member"]);
    expect(desk.map((each) => each.key)).toEqual(["architect"]);
  });

  it("won't sign an architect in through the customer side, or the reverse", async () => {
    expect((await post("/api/app/test-sign-in", { account: "architect" })).status).toBe(404);
    expect((await post("/api/desk/test-sign-in", { account: "customer-admin" })).status).toBe(404);
  });

  it("rejects a malformed request", async () => {
    expect((await post("/api/app/test-sign-in", { nope: 1 })).status).toBe(400);
    expect((await post("/api/app/test-sign-in")).status).toBe(400);
  });

  it("doesn't exist when local sign-in is off", async () => {
    const off = createApp(loadConfig({ ...BASE, LOCAL_SIGN_IN: "false" }), db);
    const response = await off.request("/api/desk/test-sign-in", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: ORIGIN },
      body: JSON.stringify({ account: "architect" }),
    });
    expect(response.status).toBe(401);
    expect((await off.request("/api/desk/test-accounts")).status).toBe(401);
  });
});

describe("the gate", () => {
  it("returns the signed-in person on each side", async () => {
    const appCookie = await signIn("/api/app", "customer-member");
    const deskCookie = await signIn("/api/desk", "architect");
    const member = await app.request("/api/app/me", { headers: { Cookie: appCookie } });
    const architect = await app.request("/api/desk/me", { headers: { Cookie: deskCookie } });
    expect(await member.json()).toMatchObject({
      name: "Tom Walsh",
      memberships: [{ org: { id: "health-assist" }, role: "customer_member" }],
    });
    expect(await architect.json()).toMatchObject({ name: "Alex Reid", architect: true });
  });

  it("refuses no session, a forged one and an expired one", async () => {
    expect((await app.request("/api/desk/me")).status).toBe(401);
    const forged = await app.request("/api/desk/me", {
      headers: { Cookie: "av_desk_session=eyJhbGciOiJub25lIn0.e30." },
    });
    expect(forged.status).toBe(401);
    const expired = await signSession("p-alex", { ...DESK, ttl: -10 }, config);
    const late = await app.request("/api/desk/me", {
      headers: { Cookie: `av_desk_session=${expired}` },
    });
    expect(late.status).toBe(401);
  });

  it("never accepts a customer's token on the desk, even under the desk's cookie name", async () => {
    const appCookie = await signIn("/api/app", "customer-admin");
    const token = appCookie.split("=")[1] ?? "";
    const response = await app.request("/api/desk/me", {
      headers: { Cookie: `av_desk_session=${token}` },
    });
    expect(response.status).toBe(401);
  });

  it("refuses a desk-signed token for someone who isn't the architect", async () => {
    const token = await signSession("p-priya", DESK, config);
    const response = await app.request("/api/desk/me", {
      headers: { Cookie: `av_desk_session=${token}` },
    });
    expect(response.status).toBe(403);
  });

  it("refuses a token for the app signed with the desk's key", async () => {
    const token = await signSession("p-priya", { ...APP, key: DESK.key }, config);
    const response = await app.request("/api/app/me", {
      headers: { Cookie: `av_app_session=${token}` },
    });
    expect(response.status).toBe(401);
  });

  it("signs out by clearing the cookie", async () => {
    const response = await post("/api/desk/sign-out");
    expect(response.status).toBe(204);
    expect(response.headers.get("set-cookie")).toMatch(/av_desk_session=;.*Max-Age=0/);
  });
});

describe("organisations", () => {
  it("gives a member their organisation's role and features", async () => {
    const cookie = await signIn("/api/app", "customer-admin");
    const health = await app.request("/api/app/orgs/health-assist", {
      headers: { Cookie: cookie },
    });
    expect(await health.json()).toEqual({
      org: { id: "health-assist", name: "Health Assist (sample)" },
      role: "customer_admin",
      features: ["ai-security-review"],
    });
    const bank = await app.request("/api/app/orgs/bank-assist", { headers: { Cookie: cookie } });
    expect(await bank.json()).toMatchObject({
      role: "customer_member",
      features: ["ai-security-review", "trust-page"],
    });
  });

  it("refuses an organisation the person isn't in, the same way whether it exists or not", async () => {
    const cookie = await signIn("/api/app", "customer-member");
    const other = await app.request("/api/app/orgs/bank-assist", { headers: { Cookie: cookie } });
    const missing = await app.request("/api/app/orgs/nowhere", { headers: { Cookie: cookie } });
    expect(other.status).toBe(403);
    expect(missing.status).toBe(403);
    expect(await other.json()).toEqual(await missing.json());
  });

  it("needs a session", async () => {
    expect((await app.request("/api/app/orgs/health-assist")).status).toBe(401);
  });

  it("isn't a desk route", async () => {
    const cookie = await signIn("/api/desk", "architect");
    const response = await app.request("/api/desk/orgs/health-assist", {
      headers: { Cookie: cookie },
    });
    expect(response.status).toBe(404);
  });
});

describe("module switches in the desk", () => {
  function put(path: string, body: unknown, cookie: string) {
    return app.request(path, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Origin: ORIGIN, Cookie: cookie },
      body: JSON.stringify(body),
    });
  }

  it("lists every customer and its modules for the architect", async () => {
    const fresh = createApp(config, await testDb());
    const response = await fresh.request("/api/desk/customers", {
      headers: { Cookie: await signIn("/api/desk", "architect") },
    });
    expect(await response.json()).toEqual({
      features: ["ai-security-review", "essential-eight", "trust-page"],
      customers: [
        {
          id: "bank-assist",
          name: "Bank Assist (sample)",
          features: ["ai-security-review", "trust-page"],
        },
        { id: "health-assist", name: "Health Assist (sample)", features: ["ai-security-review"] },
      ],
    });
  });

  it("turns a module off for a customer, logs who and why, and the console sees it", async () => {
    const own = await testDb();
    const fresh = createApp(config, own);
    const desk = await signIn("/api/desk", "architect");
    const response = await fresh.request(
      "/api/desk/customers/health-assist/features/ai-security-review",
      {
        method: "PUT",
        headers: { "Content-Type": "application/json", Origin: ORIGIN, Cookie: desk },
        body: JSON.stringify({ on: false, reason: "Paused while the contract is renewed" }),
      },
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      by: "Alex Reid",
      orgId: "health-assist",
      feature: "ai-security-review",
      on: false,
      reason: "Paused while the contract is renewed",
    });

    const customer = await signIn("/api/app", "customer-member");
    const org = await fresh.request("/api/app/orgs/health-assist", {
      headers: { Cookie: customer },
    });
    expect(await org.json()).toMatchObject({ features: [] });

    const log = await fresh.request("/api/desk/changes", { headers: { Cookie: desk } });
    expect(await log.json()).toHaveLength(1);

    // A restart: a new API over the same database, migrated and seeded again, keeps the change.
    expect(await migrate(own)).toEqual([]);
    await seedDemo(own);
    const restarted = createApp(config, own);
    const again = await restarted.request("/api/app/orgs/health-assist", {
      headers: { Cookie: customer },
    });
    expect(await again.json()).toMatchObject({ features: [] });
  });

  it("needs a reason, a real customer and a real module", async () => {
    const desk = await signIn("/api/desk", "architect");
    const path = "/api/desk/customers/health-assist/features/trust-page";
    expect((await put(path, { on: true }, desk)).status).toBe(400);
    const short = await put(path, { on: true, reason: " x " }, desk);
    expect(short.status).toBe(400);
    expect(await short.json()).toEqual({ error: "Say why, in a few words." });
    expect(
      (
        await put(
          "/api/desk/customers/nowhere/features/trust-page",
          { on: true, reason: "test it" },
          desk,
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await put(
          "/api/desk/customers/health-assist/features/payroll",
          { on: true, reason: "test it" },
          desk,
        )
      ).status,
    ).toBe(404);
  });

  it("is the architect's only: no session or a customer's session can't switch anything", async () => {
    const path = "/api/desk/customers/health-assist/features/trust-page";
    expect((await put(path, { on: true, reason: "sneaky" }, "")).status).toBe(401);
    const customer = await signIn("/api/app", "customer-admin");
    const token = customer.split("=")[1] ?? "";
    expect(
      (await put(path, { on: true, reason: "sneaky" }, `av_desk_session=${token}`)).status,
    ).toBe(401);
    expect(
      (
        await app.request("/api/app/customers/health-assist/features/trust-page", {
          method: "PUT",
          headers: { "Content-Type": "application/json", Origin: ORIGIN, Cookie: customer },
          body: JSON.stringify({ on: true, reason: "sneaky" }),
        })
      ).status,
    ).toBe(404);
  });
});

describe("the database", () => {
  it("refuses to change or remove an audit log entry", async () => {
    const own = await testDb();
    await own.query(
      "INSERT INTO audit_log (actor_id, action, detail) VALUES ('p-alex', 'test', '{}')",
    );
    await expect(own.query("UPDATE audit_log SET action = 'changed'")).rejects.toThrow(
      /append only/,
    );
    await expect(own.query("DELETE FROM audit_log")).rejects.toThrow(/append only/);
  });

  it("signs out a session whose person no longer exists", async () => {
    const own = await testDb();
    const fresh = createApp(config, own);
    const token = await signSession("p-tom", APP, config);
    await own.query("DELETE FROM people WHERE id = 'p-tom'");
    const response = await fresh.request("/api/app/me", {
      headers: { Cookie: `av_app_session=${token}` },
    });
    expect(response.status).toBe(401);
  });

  it("holds health-assist as an AI system under review", async () => {
    const { rows } = await db.query<{ id: string; org_id: string }>(
      "SELECT id, org_id FROM ai_systems",
    );
    expect(rows).toEqual([{ id: "health-assist-ivy", org_id: "health-assist" }]);
  });

  it("says the API is unhealthy when the database won't answer", async () => {
    const own = await testDb();
    const fresh = createApp(config, own);
    await own.close();
    expect((await fresh.request("/api/health")).status).toBe(503);
  });
});

describe("cross-site requests", () => {
  it("refuses a form post from another origin", async () => {
    const response = await app.request("/api/desk/sign-out", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Origin: "https://evil.example",
      },
      body: "x=1",
    });
    expect(response.status).toBe(403);
  });
});

describe("settings", () => {
  it("won't start with demo accounts outside local", () => {
    expect(() =>
      loadConfig({ ...BASE, ENVIRONMENT: "aws", COOKIE_SECURE: "true", LOCAL_SIGN_IN: "true" }),
    ).toThrow(/LOCAL_SIGN_IN/);
  });

  it("won't start with short or shared keys, or insecure cookies outside local", () => {
    expect(() => loadConfig({ ...BASE, SESSION_KEY_APP: "short" })).toThrow(/SESSION_KEY_APP/);
    expect(() => loadConfig({ ...BASE, SESSION_KEY_DESK: BASE.SESSION_KEY_APP })).toThrow(
      /must be different/,
    );
    expect(() => loadConfig({ ...BASE, ENVIRONMENT: "aws" })).toThrow(/COOKIE_SECURE/);
  });

  it("won't start with half a GitHub App, or a short or reused endpoint key", () => {
    expect(() => loadConfig({ ...BASE, GITHUB_APP_ID: "12345" })).toThrow(/together/);
    expect(() => loadConfig({ ...BASE, ENDPOINT_KEY: "short" })).toThrow(/ENDPOINT_KEY/);
    expect(() => loadConfig({ ...BASE, ENDPOINT_KEY: BASE.SESSION_KEY_DESK })).toThrow(
      /ENDPOINT_KEY/,
    );
    expect(loadConfig({ ...BASE, ENDPOINT_KEY: "", GITHUB_APP_ID: "" }).ENDPOINT_KEY).toBe(
      undefined,
    );
  });
});

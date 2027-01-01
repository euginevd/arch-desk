import { describe, expect, it } from "vitest";
import { createApp } from "./app.ts";
import { VERSION } from "./version.ts";
import { WORK } from "./audiences.ts";
import { loadConfig } from "./config.ts";
import { FEATURES } from "./features.ts";
import { signSession } from "./session.ts";
import { testDb } from "./testing.ts";

const ORIGIN = "http://localhost:5173";
const BASE = {
  ENVIRONMENT: "local",
  SESSION_KEY: "s".repeat(64),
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
async function signIn(account: string): Promise<string> {
  const response = await post("/api/work/test-sign-in", { account });
  expect(response.status).toBe(200);
  return (response.headers.get("set-cookie") ?? "").split(";")[0] ?? "";
}
const me = (Cookie: string) => app.request("/api/work/me", { headers: { Cookie } });

describe("health", () => {
  it("answers without a session", async () => {
    const response = await app.request("/api/health");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, version: VERSION });
  });
});

describe("demo sign-in", () => {
  it("lists someone with every role, then the people a demo starts with", async () => {
    const list = (await (await app.request("/api/work/test-accounts")).json()) as {
      job: string;
      name: string;
    }[];
    expect(list.map((each) => [each.job, each.name])).toEqual([
      ["Every role", "Casey"],
      ["Business requester", "Maeve"],
      ["Executive sponsor", "Ruth"],
      ["Business analyst", "Bridget"],
      ["Project manager", "Petra"],
      ["Solution architect", "Sam"],
      ["Security reviewer", "Alex"],
      ["Delivery lead", "Ravi"],
      ["Lead reviewer", "Grace"],
      ["Admin", "Jordan"],
    ]);
  });

  it("leaves out whoever has nothing to do while their features are off", async () => {
    const names = async () =>
      ((await (await app.request("/api/work/test-accounts")).json()) as { name: string }[]).map(
        (each) => each.name,
      );
    const put = (phase: string, on: boolean) =>
      db.query(
        `INSERT INTO org_features (org_id, feature, is_on) VALUES ('financial-group', $1, $2)
         ON CONFLICT (org_id, feature) DO UPDATE SET is_on = EXCLUDED.is_on`,
        [phase, on],
      );
    const later = ["design", "transition", "operate"];
    for (const phase of later) await put(phase, false);
    expect(await names()).toEqual(["Casey", "Maeve", "Ruth", "Bridget", "Petra", "Jordan"]);
    for (const phase of later) await put(phase, true);
    await put("initiate", false);
    expect(await names()).toEqual(["Casey", "Sam", "Alex", "Ravi", "Grace", "Jordan"]);
    await put("initiate", true);
  });

  it("signs one in, with a locked-down cookie and what the web app needs to know", async () => {
    const response = await post("/api/work/test-sign-in", { account: "project-team" });
    expect(await response.json()).toEqual({
      name: "Sam",
      email: "sam@financialgroup.example",
      workspace: "Financial Group",
      job: "Solution architect",
      logo: null,
      named: false,
      emails: true,
      roles: ["project_team"],
      specialties: [],
      teams: [{ id: "claims", name: "Financial crime" }],
      // Everything but what starts off (features.ts), and the demo has the second team on.
      features: FEATURES.filter(
        (each) => !["software-factory", "portfolio-team", "tests-on-plan"].includes(each),
      ),
      featuresPage: true,
      can: [
        "home.read",
        "requests.check",
        "requests.message",
        "requests.read",
        "builds.answer",
        "builds.link",
        "requirements.write",
        "messages.read",
        "conversation.read",
        "conversation.write",
        "designs.read",
        "designs.submit",
        "templates.read",
        "reviews.load",
        "findings.claim-fixed",
        "findings.ask",
        "conditions.evidence",
        "rules.read",
        "testing.read",
        "testing.connect",
        "testing.fix",
        "desk.ask",
        "own.workspace",
        "own.passkeys",
        "own.sign-in",
        "own.emails",
      ],
      demo: true,
      resets: false,
      // Nothing is published here yet.
      setUp: false,
      workLogin: false,
      version: VERSION,
    });
    const cookie = response.headers.get("set-cookie") ?? "";
    expect(cookie).toMatch(/^ad_session=/);
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Strict");
    expect(cookie).toContain("Path=/api/work");
  });

  it("rejects a malformed request, and an account that isn't there", async () => {
    expect((await post("/api/work/test-sign-in", { nope: 1 })).status).toBe(400);
    expect((await post("/api/work/test-sign-in")).status).toBe(400);
    expect((await post("/api/work/test-sign-in", { account: "architect" })).status).toBe(404);
  });

  it("doesn't exist when local sign-in is off", async () => {
    const off = createApp(loadConfig({ ...BASE, LOCAL_SIGN_IN: "false" }), db);
    const response = await off.request("/api/work/test-sign-in", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: ORIGIN },
      body: JSON.stringify({ account: "named-architect" }),
    });
    expect(response.status).toBe(401);
    expect((await off.request("/api/work/test-accounts")).status).toBe(401);
  });
});

describe("the gate", () => {
  it("refuses no session, a forged one and an expired one", async () => {
    expect((await app.request("/api/work/me")).status).toBe(401);
    expect((await me("ad_session=eyJhbGciOiJub25lIn0.e30.")).status).toBe(401);
    const expired = await signSession("p-alex", { ...WORK, ttl: -10 }, config);
    expect((await me(`ad_session=${expired}`)).status).toBe(401);
    const otherKey = await signSession("p-alex", { ...WORK, key: () => "x".repeat(64) }, config);
    expect((await me(`ad_session=${otherKey}`)).status).toBe(401);
  });

  it("signs out by clearing the cookie", async () => {
    const response = await post("/api/work/sign-out");
    expect(response.status).toBe(204);
    expect(response.headers.get("set-cookie")).toMatch(/ad_session=;.*Max-Age=0/);
  });

  it("has nothing left at the two old sides", async () => {
    const Cookie = await signIn("named-architect");
    for (const path of [
      "/api/app/me",
      "/api/desk/me",
      "/api/desk/reviews",
      "/api/desk/customers",
    ]) {
      expect((await app.request(path, { headers: { Cookie } })).status, path).toBe(404);
    }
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
    const token = await signSession("p-tom", WORK, config);
    await own.query("DELETE FROM people WHERE id = 'p-tom'");
    const response = await fresh.request("/api/work/me", {
      headers: { Cookie: `ad_session=${token}` },
    });
    expect(response.status).toBe(401);
  });

  it("holds the sample system as an AI system under review", async () => {
    const { rows } = await db.query<{ id: string; org_id: string }>(
      "SELECT id, org_id FROM ai_systems",
    );
    expect(rows).toEqual([{ id: "member-assistant", org_id: "financial-group" }]);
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
    const response = await app.request("/api/work/sign-out", {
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

  it("won't start with a short key or none, or insecure cookies outside local", () => {
    expect(() => loadConfig({ ...BASE, SESSION_KEY: "short" })).toThrow(/SESSION_KEY/);
    expect(() => loadConfig({ ...BASE, SESSION_KEY: "" })).toThrow(/SESSION_KEY/);
    expect(() => loadConfig({ ...BASE, ENVIRONMENT: "aws" })).toThrow(/COOKIE_SECURE/);
  });

  it("still starts on an .env from before there was one key", () => {
    const old = { ...BASE, SESSION_KEY: "", SESSION_KEY_APP: "a".repeat(64) };
    const desk = "d".repeat(64);
    expect(loadConfig({ ...old, SESSION_KEY_DESK: desk }).SESSION_KEY).toBe(desk);
    expect(() => loadConfig(old)).toThrow(/SESSION_KEY/);
  });

  it("won't start with a short or reused endpoint key", () => {
    expect(() => loadConfig({ ...BASE, ENDPOINT_KEY: "short" })).toThrow(/ENDPOINT_KEY/);
    expect(() => loadConfig({ ...BASE, ENDPOINT_KEY: BASE.SESSION_KEY })).toThrow(/ENDPOINT_KEY/);
    expect(loadConfig({ ...BASE, ENDPOINT_KEY: "" }).ENDPOINT_KEY).toBe(undefined);
  });
});

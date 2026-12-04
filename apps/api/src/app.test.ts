import { describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import { APP, DESK } from "./audiences.js";
import { loadConfig } from "./config.js";
import { signSession } from "./session.js";

const ORIGIN = "http://localhost:5173";
const BASE = {
  ENVIRONMENT: "local",
  SESSION_KEY_APP: "a".repeat(64),
  SESSION_KEY_DESK: "d".repeat(64),
  COOKIE_SECURE: "false",
};

const config = loadConfig({ ...BASE, LOCAL_SIGN_IN: "true" });
const app = createApp(config);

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
      role: "customer_admin",
      org: { id: "health-assist" },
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
    const off = createApp(loadConfig({ ...BASE, LOCAL_SIGN_IN: "false" }));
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
    expect(await member.json()).toMatchObject({ name: "Tom Walsh", role: "customer_member" });
    expect(await architect.json()).toMatchObject({ name: "Alex Reid", role: "architect" });
  });

  it("refuses no session, a forged one and an expired one", async () => {
    expect((await app.request("/api/desk/me")).status).toBe(401);
    const forged = await app.request("/api/desk/me", {
      headers: { Cookie: "av_desk_session=eyJhbGciOiJub25lIn0.e30." },
    });
    expect(forged.status).toBe(401);
    const expired = await signSession(
      { id: "x", name: "X", email: "x@x.example", role: "architect", org: null },
      { ...DESK, ttl: -10 },
      config,
    );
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

  it("refuses a desk-signed token whose role isn't allowed there", async () => {
    const token = await signSession(
      {
        id: "p-x",
        name: "X",
        email: "x@x.example",
        role: "customer_admin",
        org: { id: "o", name: "O" },
      },
      DESK,
      config,
    );
    const response = await app.request("/api/desk/me", {
      headers: { Cookie: `av_desk_session=${token}` },
    });
    expect(response.status).toBe(403);
  });

  it("refuses a token for the app signed with the desk's key", async () => {
    const token = await signSession(
      {
        id: "p-x",
        name: "X",
        email: "x@x.example",
        role: "customer_admin",
        org: { id: "o", name: "O" },
      },
      { ...APP, key: DESK.key },
      config,
    );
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
});

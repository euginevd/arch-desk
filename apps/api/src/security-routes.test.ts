// The Security page's figures come from how this server is set up, never from the page.
import { afterEach, beforeEach, expect, it } from "vitest";
import { createApp } from "./app.ts";
import { WORK } from "./audiences.ts";
import { loadConfig } from "./config.ts";
import type { Db } from "./db.ts";
import type { SecurityView } from "./security-routes.ts";
import { signSession } from "./session.ts";
import { testDb } from "./testing.ts";

const config = loadConfig({
  ENVIRONMENT: "local",
  SESSION_KEY: "s".repeat(64),
  COOKIE_SECURE: "false",
  DATABASE_URL: "postgres://not-used-in-tests",
});
let db: Db;
beforeEach(async () => {
  db = await testDb();
});
afterEach(() => db.close());

const security = async (person = "p-jordan", over: Partial<typeof config> = {}) => {
  const set = { ...config, ...over };
  const response = await createApp(set, db).request("/api/work/security", {
    headers: { Cookie: `${WORK.cookie}=${await signSession(person, WORK, set)}` },
  });
  return { status: response.status, body: (await response.json()) as SecurityView };
};

it("says what's off as well as what's on", async () => {
  const { body } = await security();
  expect(body).toMatchObject({
    ...{ signIn: "passkey", demo: false, sealed: false, https: false, keepDays: null },
    ...{ failed: { day: 0, week: 0 }, sessionHours: 8, signMinutes: 10 },
    budget: { monthlyUsd: null },
    planted: { followed: 0 },
  });
  // The architects have no tools at all. The page says so because this is 0.
  expect(body.tools.architects).toBe(0);
  expect(body.tools.assistant).toBeGreaterThan(0);
});

it("says a demo is a demo", async () => {
  const { body } = await security("p-jordan", { LOCAL_SIGN_IN: true });
  expect(body).toMatchObject({ demo: true, signIn: "demo" });
});

it("is only for an administrator", async () => {
  expect((await security("p-alex")).status).toBe(403);
});

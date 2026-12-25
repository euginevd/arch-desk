// Single sign-on (#103), all the way through: a real server stands in for the provider.
import { checkAlerts, handleAlert, openAlerts } from "./alerts.ts";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from "vitest";
import { createApp } from "./app.ts";
import { WORK } from "./audiences.ts";
import { loadConfig } from "./config.ts";
import type { Db } from "./db.ts";
import { enrol } from "./enrol.ts";
import { passkeyData } from "./passkeys.ts";
import { ROLES } from "./roles.ts";
import { signSession } from "./session.ts";
import { countFailedSignIns } from "./sign-in-failures.ts";
import { softPasskey, testDb } from "./testing.ts";
import { type Account, type FakeProvider, fakeProvider, STAND_IN } from "./testing-provider.ts";
import { findWorker } from "./workers.ts";

const ORIGIN = "http://localhost:5173";
const BACK = `${ORIGIN}/api/work/sso/callback`;
const BASE = {
  ENVIRONMENT: "local",
  SESSION_KEY: "s".repeat(64),
  COOKIE_SECURE: "false",
  DATABASE_URL: "postgres://not-used-in-tests",
};
const NOOR: Account = {
  oid: "aaaaaaaa-0000-0000-0000-000000000001",
  name: "Noor Haddad",
  username: "Noor@Example.org",
  roles: ["named_architect", "something_else"],
};
const LEE: Account = {
  oid: "aaaaaaaa-0000-0000-0000-000000000002",
  name: "Lee Park",
  username: "lee@example.org",
  roles: ["project_team"],
};
/** Shares an email with Sam, who's already here. */
const SAM: Account = {
  oid: "aaaaaaaa-0000-0000-0000-000000000003",
  name: "Sam",
  username: "sam@financialgroup.example",
  roles: ["administrator"],
};
const NOBODY: Account = {
  oid: "aaaaaaaa-0000-0000-0000-000000000004",
  name: "Kit Moss",
  username: "kit@example.org",
};

let db: Db;
let provider: FakeProvider;
let logged: MockInstance<typeof console.error>;
const closing: (() => Promise<void>)[] = [];

const stand = async (options: Partial<Parameters<typeof fakeProvider>[0]> = {}) => {
  const made = await fakeProvider({
    redirectUri: BACK,
    accounts: structuredClone([NOOR, LEE, SAM, NOBODY]),
    ...options,
  });
  closing.push(() => made.close());
  return made;
};

beforeEach(async () => {
  logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
  db = await testDb();
  provider = await stand();
});
afterEach(async () => {
  vi.useRealTimers();
  // Whatever went wrong, no secret, code or token reached the log.
  const words = JSON.stringify(logged.mock.calls);
  expect(words).not.toContain(STAND_IN.secret);
  expect(words).not.toContain("eyJ");
  expect(words).not.toContain("someone@example.org");
  logged.mockRestore();
  for (const close of closing.splice(0)) await close();
  await db.close();
});

/** One browser: it keeps its cookies, and sends the ones a browser would. */
function browser(env: Record<string, string> = provider.env) {
  const config = loadConfig({ ...BASE, ...env });
  const app = createApp(config, db);
  const jar = new Map<string, string>();
  const send = async (path: string, init: { body?: unknown; from?: "elsewhere" } = {}) => {
    const sent = [...jar].filter(
      // A link from another site doesn't bring the Strict session cookie.
      ([name]) => (name === WORK.cookie ? !init.from : path.startsWith("/sso")),
    );
    const response = await app.request(`/api/work${path}`, {
      method: init.body === undefined ? "GET" : "POST",
      headers: {
        Origin: ORIGIN,
        "Content-Type": "application/json",
        Cookie: sent.map(([name, value]) => `${name}=${value}`).join("; "),
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
    for (const each of response.headers.getSetCookie()) {
      const [name = "", value = ""] = (each.split(";")[0] ?? "").split("=");
      if (value) jar.set(name, value);
      else jar.delete(name);
    }
    return response;
  };
  const json = async (response: Response) => (await response.json()) as never;
  const start = async (path = "/sso/start", body: unknown = {}) => {
    const response = await send(path, { body });
    return (await json(response)) as { url: string };
  };
  /** Comes back from the provider. Answers with the page it lands on. */
  const land = async (to: URL) => {
    expect(to.href.startsWith(BACK)).toBe(true);
    const response = await send(`/sso/callback${to.search}`, { from: "elsewhere" });
    expect(response.status).toBe(302);
    return response.headers.get("location");
  };
  const signIn = async (who: Account, path?: string, body?: unknown) =>
    land(await provider.pick((await start(path, body)).url, who.oid));
  const me = async () => {
    const response = await send("/me");
    return response.status === 200 ? ((await json(response)) as Record<string, unknown>) : null;
  };
  return { app, config, jar, send, json, start, land, signIn, me };
}

const setRoles = (who: Account, roles: string[] | undefined) => {
  const found = provider.accounts.find((each) => each.oid === who.oid);
  if (!found) throw new Error("no such account");
  if (roles) found.roles = roles;
  else delete found.roles;
};
const log = async () =>
  (
    await db.query<{ actor_id: string | null; action: string; detail: Record<string, unknown> }>(
      "SELECT actor_id, action, detail FROM audit_log ORDER BY id",
    )
  ).rows;
const refusals = async () =>
  (await log()).filter((each) => each.action === "auth.sign_in.refused").map((e) => e.detail.why);
const idOf = async (who: Account) =>
  (
    await db.query<{ person_id: string }>("SELECT person_id FROM work_logins WHERE subject = $1", [
      who.oid,
    ])
  ).rows[0]?.person_id;
/** Calls as a person here who used a passkey just now. */
const asPerson = async (id: string, b = browser()) => {
  b.jar.set(WORK.cookie, await signSession(id, WORK, b.config));
  return b;
};

describe("a work login", () => {
  it("signs a new person in with the role their provider gives them", async () => {
    const b = browser();
    expect(await b.json(await b.send("/sign-in-options"))).toEqual({ workLogin: true });
    expect(await b.signIn(NOOR)).toBe("/sign-in#/signed-in");
    expect(await b.me()).toMatchObject({
      name: "Noor Haddad",
      email: "noor@example.org",
      // The value that isn't one of ours gives nothing.
      roles: ["named_architect"],
      workLogin: true,
    });
    const id = await idOf(NOOR);
    expect((await log()).map((each) => [each.actor_id, each.action, each.detail])).toEqual([
      [null, "person.add", { person: id, from: "work-login" }],
      [
        null,
        "person.roles",
        { person: id, given: ["named_architect"], taken: [], from: "work-login" },
      ],
      [id, "auth.sign_in", { method: "work-login" }],
    ]);
    // The same person next time.
    expect(await browser().signIn(NOOR)).toBe("/sign-in#/signed-in");
    expect(await idOf(NOOR)).toBe(id);
  });

  it.each(ROLES)("gives %s to someone with that app role", async (role) => {
    setRoles(NOOR, [role]);
    const b = browser();
    await b.signIn(NOOR);
    expect((await b.me())?.roles).toEqual([role]);
  });

  it("asks with PKCE, a state and a nonce, and never sends the secret through the browser", async () => {
    const b = browser();
    const response = await b.send("/sso/start", { body: {} });
    const { url } = (await b.json(response)) as { url: string };
    const ask = new URL(url).searchParams;
    expect(Object.fromEntries(ask)).toMatchObject({
      client_id: STAND_IN.clientId,
      response_type: "code",
      response_mode: "query",
      redirect_uri: BACK,
      scope: "openid profile email",
      code_challenge_method: "S256",
    });
    for (const name of ["nonce", "code_challenge"]) expect(ask.get(name)).toMatch(/^[\w-]{43}$/);
    expect(ask.get("state")).toMatch(/^s[\w-]{43}$/);
    expect(ask.has("prompt")).toBe(false);
    const other = await b.start("/sso/start", { choose: true });
    expect(new URL(other.url).searchParams.get("prompt")).toBe("select_account");
    expect(url).not.toContain(encodeURIComponent(STAND_IN.secret));
    expect(response.headers.get("set-cookie")).toMatch(
      /^ad_sso=[\w-]{43}; Max-Age=600; Path=\/api\/work\/sso; HttpOnly; SameSite=Lax$/,
    );
    // The session's own cookie stays Strict.
    const back = await provider.pick(url, NOOR.oid);
    const landed = await b.send(`/sso/callback${back.search}`, { from: "elsewhere" });
    expect(landed.headers.get("set-cookie")).toMatch(/^ad_session=.*HttpOnly; SameSite=Strict$/);
    // Only fingerprints of the state are kept, and the attempt is gone.
    expect((await db.query("SELECT 1 FROM sso_attempts")).rows).toHaveLength(1);
  });

  it("lets nobody in without a role, and adds nobody", async () => {
    const b = browser();
    expect(await b.signIn(NOBODY)).toBe("/sign-in#/sign-in/no-role");
    expect(await b.me()).toBeNull();
    setRoles(NOBODY, ["Administrator", "admin"]);
    expect(await b.signIn(NOBODY)).toBe("/sign-in#/sign-in/no-role");
    expect(await idOf(NOBODY)).toBeUndefined();
    expect(await refusals()).toEqual(["no-role", "no-role"]);
    expect((await log()).at(-1)?.detail).toMatchObject({ login: NOBODY.oid });
  });

  it("follows a change of role at the next sign-in, and ends the access with the last one", async () => {
    const b = browser();
    await b.signIn(LEE);
    const id = (await idOf(LEE)) ?? "";
    await db.query("INSERT INTO project_team_members VALUES ('claims', $1)", [id]);
    await b.signIn(LEE);
    expect(await b.me()).toMatchObject({ teams: [{ id: "claims" }] });

    setRoles(LEE, ["lead_reviewer"]);
    // Until then, nothing changes.
    expect(await b.me()).toMatchObject({ roles: ["project_team"] });
    await b.signIn(LEE);
    // The project teams went with the role that needs them.
    expect(await b.me()).toMatchObject({ roles: ["lead_reviewer"], teams: [] });

    setRoles(LEE, undefined);
    expect(await b.signIn(LEE)).toBe("/sign-in#/sign-in/no-role");
    expect(await b.me()).toBeNull();
    const last = (await log()).filter((each) => each.action === "person.roles").at(-1);
    expect(last).toMatchObject({ actor_id: null, detail: { given: [], taken: ["lead_reviewer"] } });
  });

  it("lets nobody in on a role that's gone, until it's changed there", async () => {
    const b = browser();
    for (const role of ["reviewer", "chief_architect", "operator", "rules_owner", "risk_audit"]) {
      setRoles(LEE, [role]);
      expect(await b.signIn(LEE), role).toBe("/sign-in#/sign-in/no-role");
      expect(await b.me()).toBeNull();
    }
    setRoles(LEE, ["chief_architect", "named_architect"]);
    await b.signIn(LEE);
    expect(await b.me()).toMatchObject({ roles: ["named_architect"] });
  });

  it("knows a person by their id there, whatever happens to their name and email", async () => {
    const b = browser();
    await b.signIn(NOOR);
    const id = await idOf(NOOR);
    const noor = provider.accounts[0];
    if (!noor) throw new Error("no Noor");
    noor.name = "Noor Haddad-Lim";
    noor.username = "noor.lim@example.org";
    await b.signIn(NOOR);
    expect(await b.me()).toMatchObject({ name: "Noor Haddad-Lim", email: "noor.lim@example.org" });
    expect(await idOf(NOOR)).toBe(id);
    // An email someone else here has stays theirs.
    noor.username = "alex@financialgroup.example";
    await b.signIn(NOOR);
    expect(await b.me()).toMatchObject({ email: "noor.lim@example.org" });
  });

  it("puts a project team's person on no team until an administrator does", async () => {
    const b = browser();
    await b.signIn(LEE);
    expect(await b.me()).toMatchObject({ roles: ["project_team"], teams: [] });
    const admin = await asPerson("p-jordan");
    const id = (await idOf(LEE)) ?? "";
    const put = (body: unknown) =>
      admin.app.request(`/api/work/settings/people/${id}`, {
        method: "PUT",
        headers: {
          Origin: ORIGIN,
          "Content-Type": "application/json",
          Cookie: `${WORK.cookie}=${admin.jar.get(WORK.cookie) ?? ""}`,
        },
        body: JSON.stringify(body),
      });
    expect((await put({ roles: ["project_team"], teams: ["claims"] })).status).toBe(200);
    // Their roles aren't set here.
    const refused = await put({ roles: ["administrator"], teams: [] });
    expect(refused.status).toBe(409);
    expect(await refused.json()).toMatchObject({ reason: "work-login" });
    await b.signIn(LEE);
    expect(await b.me()).toMatchObject({ teams: [{ id: "claims" }] });
  });
});

describe("what comes back from the provider", () => {
  const outcome = async (twist: Parameters<FakeProvider["twist"]>[0]) => {
    provider.twist(twist);
    const b = browser();
    const page = await b.signIn(NOOR);
    expect(await b.me()).toBeNull();
    expect(await idOf(NOOR)).toBeUndefined();
    return page;
  };
  const past = Math.floor(Date.now() / 1000) - 3600;

  it.each([
    ["signed by a key it doesn't publish", { wrongKey: true }],
    ["signed with the client secret", { hs256: true }],
    ["not signed", { unsigned: true }],
    ["from another issuer", { claims: { iss: "https://login.example/other/v2.0" } }],
    ["for another app", { claims: { aud: "another-app" } }],
    ["for two apps", { claims: { aud: [STAND_IN.clientId, "another-app"] } }],
    ["from another tenant", { claims: { tid: "99999999-2222-3333-4444-555555555555" } }],
    ["with no tenant", { claims: { tid: undefined } }],
    ["for another request", { claims: { nonce: "another" } }],
    ["with no nonce", { claims: { nonce: undefined } }],
    ["expired", { claims: { exp: past } }],
    ["with no expiry", { claims: { exp: undefined } }],
    ["not valid yet", { claims: { nbf: past + 7200 } }],
    ["with roles that aren't a list", { claims: { roles: "administrator" } }],
  ])("refuses a token %s", async (_, twist) => {
    expect(await outcome(twist)).toBe("/sign-in#/sign-in/not-accepted");
    expect(await refusals()).toEqual(["not-accepted"]);
  });

  it("allows a clock a little out, and no more", async () => {
    const now = Math.floor(Date.now() / 1000);
    provider.twist({ claims: { exp: now - 30 } });
    expect(await browser().signIn(NOOR)).toBe("/sign-in#/signed-in");
    provider.twist({ claims: { exp: now - 90 } });
    expect(await browser().signIn(NOOR)).toBe("/sign-in#/sign-in/not-accepted");
  });

  it("works once: not twice, not in another browser, and not late", async () => {
    const b = browser();
    const { url } = await b.start();
    const back = await provider.pick(url, NOOR.oid);
    // Someone else's browser, with a cookie of its own, or none.
    const other = browser();
    expect(await other.land(back)).toBe("/sign-in#/sign-in/start-again");
    await other.start();
    expect(await other.land(back)).toBe("/sign-in#/sign-in/start-again");
    expect(await other.me()).toBeNull();
    expect(await b.land(back)).toBe("/sign-in#/signed-in");
    expect(await b.land(back)).toBe("/sign-in#/sign-in/start-again");

    const late = await provider.pick((await b.start()).url, NOOR.oid);
    await db.query("UPDATE sso_attempts SET expires_at = now() - interval '1 second'");
    expect(await b.land(late)).toBe("/sign-in#/sign-in/start-again");
    // None of those was anyone's failed sign-in.
    expect(await refusals()).toEqual([]);
  });

  it("goes only to its own pages, whatever the address says", async () => {
    const b = browser();
    const { url } = await b.start();
    const back = await provider.pick(url, NOOR.oid);
    back.searchParams.set("redirect_uri", "https://elsewhere.example");
    back.searchParams.set("return_to", "//elsewhere.example");
    expect(await b.land(back)).toBe("/sign-in#/signed-in");
    const junk = await b.send("/sso/callback?state=//elsewhere.example&error=%3Cscript%3E");
    expect(junk.headers.get("location")).toBe("/sign-in#/sign-in/start-again");
  });

  it("says when the person cancelled, the provider had trouble, or it names someone else", async () => {
    const b = browser();
    const cancelled = await provider.pick((await b.start()).url, "nobody");
    expect(await b.land(cancelled)).toBe("/sign-in#/sign-in/cancelled");
    const answer = async (change: Record<string, string>) => {
      const back = await provider.pick((await b.start()).url, "nobody");
      for (const [name, value] of Object.entries(change)) back.searchParams.set(name, value);
      return b.land(back);
    };
    expect(await answer({ error: "temporarily_unavailable" })).toBe(
      "/sign-in#/sign-in/provider-down",
    );
    expect(await answer({ error: "unauthorized_client" })).toBe("/sign-in#/sign-in/setup");
    expect(await answer({ error: "<b>eyJ</b>" })).toBe("/sign-in#/sign-in/setup");
    expect(await answer({ iss: "https://elsewhere.example" })).toBe(
      "/sign-in#/sign-in/not-accepted",
    );
    // Changing your mind isn't a failure.
    expect(await refusals()).toEqual(["provider-down", "setup", "setup", "not-accepted"]);
  });

  it("says when the provider doesn't answer, and doesn't hang on it", async () => {
    expect(await outcome({ tokenAnswer: { status: 503, body: null } })).toBe(
      "/sign-in#/sign-in/provider-down",
    );
    expect(await outcome({ keysDown: true })).toBe("/sign-in#/sign-in/provider-down");
    expect(await outcome({ tokenAnswer: { status: 400, body: { error: "invalid_client" } } })).toBe(
      "/sign-in#/sign-in/setup",
    );
    await provider.close();
    const refused = await browser().send("/sso/start", { body: {} });
    expect(refused.status).toBe(503);
    expect(await refused.json()).toMatchObject({
      error: expect.stringContaining("isn't answering") as string,
    });
  });

  it("logs Entra's own code for a wrong secret, and nothing else it said", async () => {
    const b = browser({ ...provider.env, SSO_CLIENT_SECRET: "wrong" });
    expect(await b.signIn(NOOR)).toBe("/sign-in#/sign-in/setup");
    expect(logged).toHaveBeenCalledWith(
      expect.stringContaining(`"says":"The code wasn't swapped: invalid_client, AADSTS7000215"`),
    );
  });

  it("takes a new signing key without a restart", async () => {
    const b = browser();
    expect(await b.signIn(NOOR)).toBe("/sign-in#/signed-in");
    provider.rotate();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.now() + 60_000);
    expect(await b.signIn(NOOR)).toBe("/sign-in#/signed-in");
  });
});

describe("multi-factor authentication", () => {
  it.each([
    ["doesn't say how they signed in", undefined],
    ["shows a password alone", ["pwd"]],
    ["shows a sign-in at another provider", ["fed"]],
  ])("is refused when the token %s, and nobody is added", async (_, amr) => {
    provider.twist({ claims: { amr } });
    const b = browser();
    expect(await b.signIn(NOOR)).toBe("/sign-in#/sign-in/no-mfa");
    expect(await b.me()).toBeNull();
    expect(await idOf(NOOR)).toBeUndefined();
    expect(await refusals()).toEqual(["no-mfa"]);
    expect(JSON.stringify(logged.mock.calls)).toContain("multi-factor");
  });

  it("is checked at every sign-in, and leaves a one-time link unused", async () => {
    const b = browser();
    await b.signIn(NOOR);
    const before = b.jar.get(WORK.cookie);
    provider.twist({ claims: { amr: ["pwd"] } });
    expect(await b.signIn(NOOR, "/sso/again")).toBe("/sign-in#/signed-in-again/no-mfa");
    expect(b.jar.get(WORK.cookie)).toBe(before);
    const { token } = await passkeyData(db).enrol({ id: "p-sam", orgId: "financial-group" }, null);
    expect(await browser().signIn(SAM, "/sso/start", { token })).toBe("/sign-in#/sign-in/no-mfa");
    expect(await passkeyData(db).enrolment(token)).toBeTruthy();
  });
});

describe("a stronger sign-in to sign with", () => {
  const strong = () => browser({ ...provider.env, SSO_SIGN_CONTEXT: "C1" });
  const signing = async (b: ReturnType<typeof browser>) =>
    (await b.send("/settings/project-teams", { body: { name: `T${String(Math.random())}` } }))
      .status;
  beforeEach(() => {
    setRoles(NOOR, ["administrator"]);
  });

  it("asks for the context, and only then lets them sign", async () => {
    const b = strong();
    await b.signIn(NOOR);
    expect(provider.asked.at(-1)?.has("claims")).toBe(false);
    // They signed in a second ago, with two factors. That's enough to look around.
    expect((await b.me())?.roles).toEqual(["administrator"]);
    expect(await signing(b)).toBe(403);
    expect(await b.signIn(NOOR, "/sso/again")).toBe("/sign-in#/signed-in-again/ok");
    expect(JSON.parse(provider.asked.at(-1)?.get("claims") ?? "")).toEqual({
      id_token: { acrs: { essential: true, value: "c1" } },
    });
    expect(await signing(b)).toBe(201);
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.now() + 11 * 60_000);
    expect(await signing(b)).toBe(403);
  });

  it.each([undefined, [], ["c2", "c11"], "c11"])("refuses a token with acrs %s", async (acrs) => {
    const b = strong();
    await b.signIn(NOOR);
    provider.twist({ claims: { acrs } });
    expect(await b.signIn(NOOR, "/sso/again")).toBe("/sign-in#/signed-in-again/not-strong");
    expect(await signing(b)).toBe(403);
    expect(await refusals()).toEqual(["not-strong"]);
  });

  it("takes the context as a word on its own, and forgets it when the setting changes", async () => {
    const b = strong();
    await b.signIn(NOOR);
    provider.twist({ claims: { acrs: "c1" } });
    expect(await b.signIn(NOOR, "/sso/again")).toBe("/sign-in#/signed-in-again/ok");
    expect(await signing(b)).toBe(201);
    const other = browser({ ...provider.env, SSO_SIGN_CONTEXT: "c2" });
    other.jar.set(WORK.cookie, b.jar.get(WORK.cookie) ?? "");
    expect(await signing(other)).toBe(403);
  });

  it("isn't asked of someone with a passkey, or when it isn't set", async () => {
    expect(await signing(await asPerson("p-jordan", strong()))).toBe(201);
    const b = browser();
    await b.signIn(NOOR);
    expect(await signing(b)).toBe(201);
    await b.start("/sso/again");
    expect(new URL((await b.start("/sso/again")).url).searchParams.has("claims")).toBe(false);
  });
});

describe("signing in again to sign something", () => {
  const minutes = (n: number) => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.now() + n * 60_000);
  };
  /** Making a passkey link needs a recent sign-in, like signing does. */
  const isFresh = async (b: ReturnType<typeof browser>) => {
    const response = await b.send("/settings/project-teams", {
      body: { name: `T${String(Date.now())}` },
    });
    if (response.status === 201) return true;
    expect(await response.json()).toMatchObject({ reason: "sign-in-again" });
    return false;
  };
  beforeEach(() => {
    setRoles(NOOR, ["administrator"]);
  });

  it("forces a new sign-in at the provider, and counts from the time it gives", async () => {
    const b = browser();
    await b.signIn(NOOR);
    expect(await isFresh(b)).toBe(true);
    minutes(11);
    expect(await isFresh(b)).toBe(false);
    expect(await b.signIn(NOOR, "/sso/again")).toBe("/sign-in#/signed-in-again/ok");
    const ask = provider.asked.at(-1);
    expect(Object.fromEntries(ask ?? [])).toMatchObject({
      prompt: "login",
      max_age: "0",
      login_hint: "Noor@Example.org",
    });
    expect(await isFresh(b)).toBe(true);
    expect((await log()).at(-2)).toMatchObject({
      action: "auth.sign_in",
      detail: { method: "work-login", again: true },
    });
  });

  it("isn't fooled by a trip there and back, or by a token that doesn't say when", async () => {
    const b = browser();
    // Let in on a sign-in from this morning: fine to look around, not to sign.
    provider.twist({ claims: { auth_time: Math.floor(Date.now() / 1000) - 3 * 3600 } });
    expect(await b.signIn(NOOR)).toBe("/sign-in#/signed-in");
    expect(await isFresh(b)).toBe(false);
    // The provider answers without asking them for anything.
    expect(await b.signIn(NOOR, "/sso/again")).toBe("/sign-in#/signed-in-again/not-recent");
    expect(await isFresh(b)).toBe(false);
    for (const auth_time of [undefined, Math.floor(Date.now() / 1000) + 3600]) {
      provider.twist({ claims: { auth_time } });
      expect(await b.signIn(NOOR, "/sso/again")).toBe("/sign-in#/signed-in-again/not-recent");
      expect(await b.signIn(NOOR)).toBe("/sign-in#/signed-in");
      expect(await isFresh(b)).toBe(false);
    }
    expect(await refusals()).toEqual(["not-recent", "not-recent", "not-recent"]);
  });

  it("won't take someone else, and leaves the session as it was", async () => {
    const b = browser();
    await b.signIn(NOOR);
    const before = b.jar.get(WORK.cookie);
    expect(await b.signIn(LEE, "/sso/again")).toBe("/sign-in#/signed-in-again/someone-else");
    expect(b.jar.get(WORK.cookie)).toBe(before);
    expect(await idOf(LEE)).toBeUndefined();
  });

  it("ends the session when their roles are gone by then", async () => {
    const b = browser();
    await b.signIn(NOOR);
    setRoles(NOOR, []);
    expect(await b.signIn(NOOR, "/sso/again")).toBe("/sign-in#/signed-in-again/no-role");
    expect(b.jar.has(WORK.cookie)).toBe(false);
    expect(await findWorker(db, (await idOf(NOOR)) ?? "")).toBeNull();
  });

  it("is only for someone signed in with a work login", async () => {
    expect((await browser().send("/sso/again", { body: {} })).status).toBe(401);
    const alex = await asPerson("p-alex");
    expect((await alex.send("/sso/again", { body: {} })).status).toBe(409);
  });
});

describe("someone who's already here", () => {
  const link = (id: string) => passkeyData(db).enrol({ id, orgId: "financial-group" }, null);

  it("is never matched by email", async () => {
    const b = browser();
    expect(await b.signIn(SAM)).toBe("/sign-in#/sign-in/email-taken");
    expect(await findWorker(db, "p-tom")).toMatchObject({ roles: ["project_team"] });
    expect(await b.me()).toBeNull();
  });

  it("moves to their work login through their own one-time link", async () => {
    const key = softPasskey(ORIGIN);
    await db.query(
      `INSERT INTO passkeys (id, person_id, public_key, device_type, backed_up)
       VALUES ($1, 'p-tom', '\\x00', 'singleDevice', false)`,
      [key.id],
    );
    const { token } = await link("p-tom");
    const b = browser();
    expect(await b.signIn(SAM, "/sso/start", { token })).toBe("/sign-in#/signed-in");
    expect(await idOf(SAM)).toBe("p-tom");
    // They're the same person here, with the provider's roles, and the passkey is gone.
    expect(await b.me()).toMatchObject({ name: "Sam", roles: ["administrator"] });
    expect((await db.query("SELECT 1 FROM passkeys")).rows).toHaveLength(0);
    expect((await b.send("/sso/start", { body: { token } })).status).toBe(404);
    expect((await log()).find((each) => each.action === "person.link")).toMatchObject({
      actor_id: "p-tom",
      detail: { person: "p-tom", passkeys: 1 },
    });
    // No passkey for them any more, from anywhere.
    expect((await b.send("/passkeys/link", { body: {} })).status).toBe(409);
    const jordan = await asPerson("p-jordan");
    expect((await jordan.send("/settings/people/p-tom/link", { body: {} })).status).toBe(409);
    expect(await enrol(db, { email: "sam@financialgroup.example" })).toMatchObject({
      problem: expect.stringContaining("work login") as string,
    });
  });

  it("keeps their link and their passkey when the work login has no role, or is in use", async () => {
    const { token } = await link("p-tom");
    const b = browser();
    expect(await b.signIn(NOBODY, "/sso/start", { token })).toBe("/sign-in#/sign-in/no-role");
    await browser().signIn(NOOR);
    expect(await b.signIn(NOOR, "/sso/start", { token })).toBe("/sign-in#/sign-in/already-linked");
    expect((await b.send("/enrol/check", { body: { token } })).status).toBe(200);
    const twice = await provider.pick((await b.start("/sso/start", { token })).url, SAM.oid);
    await db.query("UPDATE enrolments SET used_at = now()");
    expect(await b.land(twice)).toBe("/sign-in#/sign-in/link-used");
    expect(await findWorker(db, "p-tom")).toMatchObject({ workLogin: false });
  });

  it("always leaves an administrator with a passkey", async () => {
    // Another administrator, with a work login, isn't enough.
    await db.query("DELETE FROM person_roles WHERE person_id = 'p-casey'");
    setRoles(NOOR, ["administrator"]);
    const noor = browser();
    await noor.signIn(NOOR);
    const { token } = await link("p-jordan");
    expect(await browser().signIn(SAM, "/sso/start", { token })).toBe(
      "/sign-in#/sign-in/last-administrator",
    );
    const removed = await noor.app.request("/api/work/settings/people/p-jordan", {
      method: "DELETE",
      headers: { Origin: ORIGIN, Cookie: `${WORK.cookie}=${noor.jar.get(WORK.cookie) ?? ""}` },
    });
    expect(removed.status).toBe(409);
    expect(await removed.json()).toMatchObject({ reason: "last-administrator" });
    // With only work logins left, someone with a shell on the server can still get in.
    await db.query("DELETE FROM person_roles WHERE person_id = 'p-jordan'");
    expect(await enrol(db, { email: "new@example.org", name: "New" })).toMatchObject({
      name: "New",
    });
  });

  it("can be moved back to a passkey: removed, then added again", async () => {
    const b = browser();
    await b.signIn(LEE);
    const id = (await idOf(LEE)) ?? "";
    const jordan = await asPerson("p-jordan");
    const remove = await jordan.app.request(`/api/work/settings/people/${id}`, {
      method: "DELETE",
      headers: { Origin: ORIGIN, Cookie: `${WORK.cookie}=${jordan.jar.get(WORK.cookie) ?? ""}` },
    });
    expect(remove.status).toBe(204);
    // Signed out at once. The provider can still let them back in, as themselves.
    expect(await b.me()).toBeNull();
    expect(await b.signIn(LEE)).toBe("/sign-in#/signed-in");
    expect(await idOf(LEE)).toBe(id);

    await jordan.app.request(`/api/work/settings/people/${id}`, {
      method: "DELETE",
      headers: { Origin: ORIGIN, Cookie: `${WORK.cookie}=${jordan.jar.get(WORK.cookie) ?? ""}` },
    });
    const added = await jordan.send("/settings/people", {
      body: { name: "Lee Park", email: LEE.username, roles: ["named_architect"], teams: [] },
    });
    expect(added.status).toBe(201);
    expect(await added.json()).toMatchObject({
      person: { id, workLogin: false, joined: false, roles: ["named_architect"] },
    });
    expect(await b.signIn(LEE)).toBe("/sign-in#/sign-in/email-taken");
  });
});

describe("passkeys once single sign-on is on", () => {
  const keys = () => passkeyData(db);
  type Browser = ReturnType<typeof browser>;
  const addKey = async (b: Browser, token: string, key = softPasskey(ORIGIN)) => {
    const start = await b.send("/enrol/start", { body: { token } });
    if (start.status !== 200) return { status: start.status, key };
    const { id, options } = await b.json(start);
    const body = { token, id, response: key.create(options) };
    return { status: (await b.send("/enrol/finish", { body })).status, key };
  };
  const linkFor = async (id: string) =>
    (await keys().enrol({ id, orgId: "financial-group" }, null)).token;
  /** Someone who added a passkey before single sign-on was on. */
  const before = async (id: string) => (await addKey(browser({}), await linkFor(id))).key;
  const useKey = async (b: Browser, key: ReturnType<typeof softPasskey>) => {
    const { id, options } = await b.json(await b.send("/passkey/start", { body: {} }));
    return b.send("/passkey/finish", { body: { id, response: key.get(options, {}) } });
  };
  const mayAdd = async (id: string) => {
    const b = browser();
    const token = await linkFor(id);
    const { passkey } = (await b.json(await b.send("/enrol/check", { body: { token } }))) as {
      passkey: boolean;
    };
    expect((await addKey(b, token)).status).toBe(passkey ? 200 : 409);
    return passkey;
  };

  it("takes someone with a passkey to their work login, and lets nobody be locked out", async () => {
    await before("p-jordan");
    const key = await before("p-tom");
    const b = browser();
    const answer = await useKey(b, key);
    expect(answer.status).toBe(409);
    const { reason, token } = (await b.json(answer)) as { reason: string; token: string };
    expect(reason).toBe("use-work-login");
    expect(await b.me()).toBeNull();
    // Turning up without a role changes nothing: their passkey still gets them back here.
    expect(await b.signIn(NOBODY, "/sso/start", { token })).toBe("/sign-in#/sign-in/no-role");
    expect((await useKey(b, key)).status).toBe(409);
    expect(await keys().list("p-tom")).toHaveLength(1);
    expect(await b.signIn(NOOR, "/sso/start", { token })).toBe("/sign-in#/signed-in");
    expect(await idOf(NOOR)).toBe("p-tom");
    expect(await keys().list("p-tom")).toHaveLength(0);
    // With single sign-on off again, whoever hasn't moved is where they were.
    const other = await before("p-alex");
    expect((await useKey(browser(), other)).status).toBe(409);
    expect((await useKey(browser({}), other)).status).toBe(200);
  });

  it("leaves a session that was open, and says they'll have to move", async () => {
    await before("p-jordan");
    await before("p-tom");
    expect(await (await asPerson("p-tom")).me()).toMatchObject({ mustMove: true });
    expect(await (await asPerson("p-jordan")).me()).not.toHaveProperty("mustMove");
    expect(await (await asPerson("p-tom", browser({}))).me()).not.toHaveProperty("mustMove");
  });

  it("lets the backup admin in, and add another device", async () => {
    const key = await before("p-jordan");
    expect((await useKey(browser(), key)).status).toBe(200);
    expect(await mayAdd("p-jordan")).toBe(true);
    // They can't move while nobody else could get in, even with a link sent to another admin.
    await linkFor("p-casey");
    expect(await browser().signIn(SAM, "/sso/start", { token: await linkFor("p-jordan") })).toBe(
      "/sign-in#/sign-in/last-administrator",
    );
  });

  it("raises an alert each time the backup admin signs in, until someone handles it", async () => {
    const key = await before("p-jordan");
    const check = async () => {
      await checkAlerts(db, "financial-group", () => undefined);
      return openAlerts(db, "financial-group");
    };
    // Before single sign-on it's an everyday passkey, and anyone else's only takes them to move.
    expect((await useKey(browser({}), key)).status).toBe(200);
    expect((await useKey(browser(), await before("p-tom"))).status).toBe(409);
    // The newest admin passkey is the backup, and p-tom isn't an admin.
    expect(await check()).toEqual([]);

    for (const n of [1, 2]) {
      expect((await useKey(browser(), key)).status).toBe(200);
      await check();
      expect(await check()).toHaveLength(n);
    }
    // Another device signs them in as well.
    expect(await mayAdd("p-jordan")).toBe(true);
    const all = await check();
    expect(all).toHaveLength(3);
    expect(all[0]).toMatchObject({ kind: "backup-admin", title: "The backup admin signed in" });
    expect(all[0]?.detail).toContain("Jordan");

    // Nobody looked for a month: it's still there. Handled: it's gone, and stays gone.
    await db.query("ALTER TABLE audit_log DISABLE TRIGGER USER");
    await db.query("UPDATE audit_log SET at = at - interval '30 days'");
    expect(await check()).toHaveLength(3);
    for (const { id } of all) {
      expect(await handleAlert(db, "financial-group", id, "p-jordan")).toBe(true);
    }
    expect(await check()).toEqual([]);
    expect(await check()).toEqual([]);
  });

  it("lets nobody else add one, whoever sends the link", async () => {
    await before("p-jordan");
    for (const id of ["p-tom", "p-alex", "p-grace"]) expect(await mayAdd(id)).toBe(false);
  });

  it("hands the backup to the next admin who adds one, and the last one moves", async () => {
    const old = await before("p-jordan");
    // The clock in the test database has to move between the two.
    await db.query("UPDATE passkeys SET created_at = created_at - interval '1 day'");
    expect(await mayAdd("p-casey")).toBe(true);
    const casey = await asPerson("p-casey");
    expect(await casey.json(await casey.send("/settings/people"))).toMatchObject({
      sso: { backup: "p-casey" },
    });
    expect((await useKey(browser(), old)).status).toBe(409);
    expect(await mayAdd("p-jordan")).toBe(false);
  });

  it("gives a first admin their passkey when there are none", async () => {
    expect(await mayAdd("p-jordan")).toBe(true);
  });
});

describe("the settings", () => {
  const { SSO_CLIENT_ID, SSO_TENANT_ID } = {
    SSO_CLIENT_ID: STAND_IN.clientId,
    SSO_TENANT_ID: STAND_IN.tenant,
  };
  const load = (env: Record<string, string>) => loadConfig({ ...BASE, ...env });

  it("are all there or all empty, and never beside the demo", () => {
    const right = { SSO_CLIENT_ID, SSO_TENANT_ID, SSO_CLIENT_SECRET: "a-secret-value" };
    expect(load(right)).toMatchObject(right);
    expect(load({ SSO_CLIENT_ID: "", SSO_TENANT_ID: "", SSO_CLIENT_SECRET: "" })).toBeTruthy();
    const wrong = (env: Record<string, string>) => () => load({ ...right, ...env });
    expect(wrong({ SSO_CLIENT_ID: "" })).toThrow(/SSO_CLIENT_ID/);
    expect(wrong({ SSO_TENANT_ID: "" })).toThrow(/SSO_TENANT_ID/);
    // A tenant is one organisation's, never everyone's.
    expect(wrong({ SSO_TENANT_ID: "common" })).toThrow(/SSO_TENANT_ID/);
    expect(wrong({ SSO_CLIENT_SECRET: "" })).toThrow(/SSO_CLIENT_SECRET/);
    expect(wrong({ SSO_CLIENT_CERT: "x" })).toThrow(/SSO_CLIENT_KEY/);
    expect(wrong({ SSO_CLIENT_CERT: "x", SSO_CLIENT_KEY: "y" })).toThrow(/not both/);
    expect(wrong({ SSO_ISSUER: "http://login.example" })).toThrow(/https/);
    expect(wrong({ SSO_ISSUER: "http://127.0.0.1.login.example" })).toThrow(/https/);
    expect(load({ ...right, SSO_SIGN_CONTEXT: "c25" }).SSO_SIGN_CONTEXT).toBe("c25");
    for (const id of ["c0", "c100", "mfa"]) {
      expect(wrong({ SSO_SIGN_CONTEXT: id })).toThrow(/SSO_SIGN_CONTEXT/);
    }
    expect(
      wrong({ SSO_SIGN_CONTEXT: "c1", SSO_TENANT_ID: "", SSO_ISSUER: "https://login.example" }),
    ).toThrow(/Entra/);
    expect(() => load({ SSO_SIGN_CONTEXT: "c1" })).toThrow(/SSO_CLIENT_ID/);
    expect(wrong({ DEMO: "true" })).toThrow(/demo has no single sign-on/);
    expect(wrong({ LOCAL_SIGN_IN: "true" })).toThrow(/demo has no single sign-on/);
    try {
      wrong({ SSO_TENANT_ID: "" })();
    } catch (error) {
      expect(String(error)).not.toContain("a-secret-value");
    }
  });

  it("goes to Microsoft for that tenant when only a tenant is given", async () => {
    const asked = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("no network"));
    await browser({ SSO_CLIENT_ID, SSO_TENANT_ID, SSO_CLIENT_SECRET: "x" }).send("/sso/start", {
      body: {},
    });
    expect(asked.mock.calls[0]?.[0]).toBe(
      `https://login.microsoftonline.com/${STAND_IN.tenant}/v2.0/.well-known/openid-configuration`,
    );
    asked.mockRestore();
  });

  it("offers nothing when they're empty", async () => {
    const b = browser({});
    expect(await b.json(await b.send("/sign-in-options"))).toEqual({ workLogin: false });
    expect((await b.send("/sso/start", { body: {} })).status).toBe(404);
    const back = await b.send("/sso/callback?code=x&state=y");
    expect(back.headers.get("location")).toBe("/sign-in#/sign-in/start-again");
  });

  it("works with another provider, by its address", async () => {
    provider = await stand({ basic: true });
    const env = { ...provider.env, SSO_TENANT_ID: "" };
    const b = browser(env);
    expect(await b.signIn(NOOR)).toBe("/sign-in#/signed-in");
    const { rows } = await db.query("SELECT tenant, subject FROM work_logins");
    expect(rows).toEqual([{ tenant: provider.issuer, subject: `pairwise-${NOOR.oid}` }]);
  });

  it("can prove itself with a certificate in place of a secret", async () => {
    const dir = mkdtempSync(join(tmpdir(), "sso-"));
    closing.push(() => {
      rmSync(dir, { recursive: true });
      return Promise.resolve();
    });
    const make = (name: string) => {
      const [key, cert] = [join(dir, `${name}.key`), join(dir, `${name}.crt`)];
      execFileSync(
        "openssl",
        `req -x509 -newkey rsa:2048 -nodes -days 2 -subj /CN=arch-desk -keyout ${key} -out ${cert}`.split(
          " ",
        ),
        { stdio: "ignore" },
      );
      return { key: readFileSync(key, "utf8"), cert: readFileSync(cert, "utf8") };
    };
    const [mine, other] = [make("mine"), make("other")];
    provider = await stand({ certificate: mine.cert });
    const oneLine = (pem: string) => pem.trim().replaceAll("\n", "\\n");
    const env = (cert: string, key: string) => ({
      ...provider.env,
      SSO_CLIENT_CERT: oneLine(cert),
      SSO_CLIENT_KEY: oneLine(key),
    });
    expect(await browser(env(mine.cert, mine.key)).signIn(NOOR)).toBe("/sign-in#/signed-in");
    expect(await browser(env(other.cert, other.key)).signIn(NOOR)).toBe("/sign-in#/sign-in/setup");
    expect(() => browser(env(mine.cert, other.key))).toThrow(/its own private key/);
  });
});

describe("failed sign-ins", () => {
  it("counts passkeys and work logins together", async () => {
    const b = browser();
    await b.signIn(NOBODY);
    const key = softPasskey(ORIGIN);
    const { id, options } = (await b.json(await b.send("/passkey/start", { body: {} }))) as {
      id: string;
      options: { challenge: string };
    };
    await b.send("/passkey/finish", { body: { id, response: key.get(options) } });
    expect(await countFailedSignIns(db, "financial-group", new Date(Date.now() - 3_600_000))).toBe(
      2,
    );
    expect((await log()).map((each) => each.detail)).toEqual([
      { method: "work-login", why: "no-role", login: NOBODY.oid },
      { method: "passkey", why: "unknown" },
    ]);
  });
});

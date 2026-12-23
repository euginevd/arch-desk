// AI systems and their sources (#47): a GitHub repository read through the app installed on it,
// and a test endpoint whose token is sealed and never shown again. The architect approves each
// endpoint; a customer admin can add one from the console's Integrations page.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createApp } from "./app.ts";
import { loadConfig } from "./config.ts";
import { sealer } from "./crypto.ts";
import { githubApp } from "./github.ts";
import type { System } from "./systems.ts";
import { fakeGitHub, testDb } from "./testing.ts";

const ORIGIN = "http://localhost:5173";
const BASE = {
  ENVIRONMENT: "local",
  SESSION_KEY_APP: "a".repeat(64),
  SESSION_KEY_DESK: "d".repeat(64),
  COOKIE_SECURE: "false",
  DATABASE_URL: "postgres://not-used-in-tests",
  LOCAL_SIGN_IN: "true",
  ENDPOINT_KEY: "e".repeat(64),
};
const COMMIT = "89abcdef0123456789abcdef0123456789abcdef";
const TOKEN = "tok-SECRET-4f2a9c71";

let gh: Awaited<ReturnType<typeof fakeGitHub>>;
beforeAll(async () => {
  gh = await fakeGitHub({
    "euginevd/health-assist": {
      installation: 77,
      refs: { main: COMMIT },
      files: ["README.md"],
      readme: "# Health Assist",
    },
  });
});
afterAll(async () => {
  await gh.close();
});

async function setUp(env: Partial<typeof BASE> = {}, withGitHub = true) {
  const db = await testDb();
  const config = loadConfig({ ...BASE, ...env });
  const app = createApp(
    config,
    db,
    null,
    withGitHub ? githubApp({ ...gh, slug: "arcvault-desk" }) : null,
  );
  const seen: string[] = [];
  const request = async (
    path: string,
    init: { method?: string; body?: unknown; cookie?: string } = {},
  ) => {
    const response = await app.request(path, {
      method: init.method ?? "GET",
      headers: {
        "Content-Type": "application/json",
        Origin: ORIGIN,
        ...(init.cookie ? { Cookie: init.cookie } : {}),
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
    const text = await response.text();
    seen.push(text);
    return { status: response.status, json: () => JSON.parse(text) as unknown, text };
  };
  const signIn = async (side: "app" | "desk", account: string) => {
    const response = await app.request(`/api/${side}/test-sign-in`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: ORIGIN },
      body: JSON.stringify({ account }),
    });
    return (response.headers.get("set-cookie") ?? "").split(";")[0] ?? "";
  };
  return {
    db,
    request,
    seen,
    architect: await signIn("desk", "architect"),
    admin: await signIn("app", "customer-admin"),
    member: await signIn("app", "customer-member"),
  };
}

const IVY = "/api/desk/systems/health-assist-ivy";
const endpoint = (baseUrl = "http://127.0.0.1:8000") => ({
  baseUrl,
  profile: "health-assist-v0",
  token: TOKEN,
});

describe("adding health-assist from the desk", () => {
  it("adds a system, connects the repo and the endpoint, and approves the endpoint", async () => {
    const t = await setUp();
    const added = await t.request("/api/desk/systems", {
      method: "POST",
      body: { org: "health-assist", name: "Health Assist", description: "Ivy and her agents." },
      cookie: t.architect,
    });
    expect(added.status).toBe(201);
    const system = added.json() as System;
    expect(system).toMatchObject({ orgId: "health-assist", repo: null, endpoint: null });
    expect(system.id).toMatch(/^health-assist-[0-9a-f]{6}$/);
    const at = `/api/desk/systems/${system.id}`;

    const repo = await t.request(`${at}/repo`, {
      method: "PUT",
      body: { repo: "https://github.com/euginevd/health-assist", ref: "main" },
      cookie: t.architect,
    });
    expect(repo.status).toBe(200);
    expect((repo.json() as System).repo).toMatchObject({
      fullName: "euginevd/health-assist",
      ref: "main",
    });

    const set = await t.request(`${at}/endpoint`, {
      method: "PUT",
      body: endpoint("http://127.0.0.1:8000/"),
      cookie: t.architect,
    });
    expect(set.status).toBe(200);
    expect((set.json() as System).endpoint).toMatchObject({
      baseUrl: "http://127.0.0.1:8000",
      profile: "health-assist-v0",
      hasToken: true,
      status: "pending",
      addedBy: "Alex Reid",
    });

    const approve = await t.request(`${at}/endpoint/approve`, {
      method: "POST",
      cookie: t.architect,
    });
    expect((approve.json() as System).endpoint).toMatchObject({
      status: "approved",
      approvedBy: "Alex Reid",
    });
    expect(
      (await t.request(`${at}/endpoint/approve`, { method: "POST", cookie: t.architect })).status,
    ).toBe(409);

    const { rows } = await t.db.query<{ action: string }>(
      "SELECT action FROM audit_log WHERE action LIKE 'system.%' ORDER BY id",
    );
    expect(rows.map((row) => row.action)).toEqual([
      "system.add",
      "system.repo.connect",
      "system.endpoint.set",
      "system.endpoint.approve",
    ]);
  });

  it("puts a changed endpoint back to waiting for approval", async () => {
    const t = await setUp();
    await t.request(`${IVY}/endpoint`, { method: "PUT", body: endpoint(), cookie: t.architect });
    await t.request(`${IVY}/endpoint/approve`, { method: "POST", cookie: t.architect });
    const changed = await t.request(`${IVY}/endpoint`, {
      method: "PUT",
      body: endpoint("http://127.0.0.1:8001"),
      cookie: t.architect,
    });
    expect((changed.json() as System).endpoint).toMatchObject({
      status: "pending",
      approvedBy: null,
    });
  });

  it("removes an endpoint and a repo", async () => {
    const t = await setUp();
    await t.request(`${IVY}/endpoint`, { method: "PUT", body: endpoint(), cookie: t.architect });
    await t.request(`${IVY}/repo`, {
      method: "PUT",
      body: { repo: "euginevd/health-assist" },
      cookie: t.architect,
    });
    const gone = await t.request(`${IVY}/endpoint`, { method: "DELETE", cookie: t.architect });
    expect((gone.json() as System).endpoint).toBeNull();
    const noRepo = await t.request(`${IVY}/repo`, { method: "DELETE", cookie: t.architect });
    expect((noRepo.json() as System).repo).toBeNull();
    expect((await t.request(`${IVY}/repo`, { method: "DELETE", cookie: t.architect })).status).toBe(
      404,
    );
  });
});

describe("refusals", () => {
  it("asks for the GitHub App to be installed on a repo it can't see", async () => {
    const t = await setUp();
    const response = await t.request(`${IVY}/repo`, {
      method: "PUT",
      body: { repo: "euginevd/not-installed" },
      cookie: t.architect,
    });
    expect(response.status).toBe(409);
    expect(response.json()).toEqual({
      error:
        "Install the ArcVault desk GitHub App on euginevd/not-installed first, then connect it again.",
      installUrl: "https://github.com/apps/arcvault-desk/installations/new",
    });
  });

  it("refuses a ref the repo doesn't have, and names that aren't owner/name", async () => {
    const t = await setUp();
    const put = (body: unknown) =>
      t.request(`${IVY}/repo`, { method: "PUT", body, cookie: t.architect });
    expect((await put({ repo: "euginevd/health-assist", ref: "nope" })).status).toBe(409);
    expect((await put({ repo: "../etc" })).status).toBe(400);
    expect((await put({ repo: "euginevd/health-assist", ref: "../../x" })).status).toBe(400);
  });

  it("can't connect a repo without the GitHub App, or an endpoint without ENDPOINT_KEY", async () => {
    const t = await setUp({ ENDPOINT_KEY: "" }, false);
    const repo = await t.request(`${IVY}/repo`, {
      method: "PUT",
      body: { repo: "euginevd/health-assist" },
      cookie: t.architect,
    });
    expect(repo.status).toBe(503);
    const set = await t.request(`${IVY}/endpoint`, {
      method: "PUT",
      body: endpoint(),
      cookie: t.architect,
    });
    expect(set.status).toBe(503);
  });

  it("takes only a bare http(s) origin and a known test profile", async () => {
    const t = await setUp();
    const put = (body: unknown) =>
      t.request(`${IVY}/endpoint`, { method: "PUT", body, cookie: t.architect });
    for (const baseUrl of [
      "http://127.0.0.1:8000/review",
      "file:///etc/passwd",
      "http://user:pw@127.0.0.1",
      "not a url",
    ]) {
      expect((await put(endpoint(baseUrl))).status).toBe(400);
    }
    expect((await put({ ...endpoint(), profile: "other" })).status).toBe(400);
    expect((await put({ ...endpoint(), token: "" })).status).toBe(400);
  });

  it("is the architect's alone to approve", async () => {
    const t = await setUp();
    await t.request(`${IVY}/endpoint`, { method: "PUT", body: endpoint(), cookie: t.architect });
    const asCustomer = await t.request(`${IVY}/endpoint/approve`, {
      method: "POST",
      cookie: t.admin,
    });
    expect(asCustomer.status).toBe(401);
    const console = await t.request(
      "/api/app/orgs/health-assist/systems/health-assist-ivy/endpoint/approve",
      { method: "POST", cookie: t.admin },
    );
    expect(console.status).toBe(404);
  });
});

describe("the token", () => {
  it("never appears in a response, the audit log, a log line or the database in the clear", async () => {
    const logs: string[] = [];
    const spies = (["log", "error", "warn", "info"] as const).map((level) =>
      vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
        logs.push(args.map(String).join(" "));
      }),
    );
    try {
      const t = await setUp();
      await t.request(`${IVY}/endpoint`, { method: "PUT", body: endpoint(), cookie: t.architect });
      await t.request(`${IVY}/endpoint/approve`, { method: "POST", cookie: t.architect });
      await t.request("/api/desk/systems", { cookie: t.architect });
      await t.request("/api/app/orgs/health-assist/systems", { cookie: t.member });
      await t.request("/api/app/orgs/health-assist/systems/health-assist-ivy/endpoint", {
        method: "PUT",
        body: endpoint(),
        cookie: t.admin,
      });
      await t.request("/api/app/orgs/health-assist/systems", { cookie: t.admin });

      const { rows: audit } = await t.db.query<{ detail: unknown }>("SELECT detail FROM audit_log");
      const { rows: stored } = await t.db.query<{ token_ciphertext: string }>(
        "SELECT token_ciphertext FROM system_endpoints",
      );
      const everything = [...t.seen, ...logs, JSON.stringify(audit), JSON.stringify(stored)];
      expect(t.seen.length).toBeGreaterThan(5);
      for (const text of everything) expect(text).not.toContain(TOKEN);
      // Nor does its sealed form leave the database.
      expect([...t.seen, ...logs, JSON.stringify(audit)].join("\n")).not.toMatch(
        /token_ciphertext|sealedToken|v1\.[\w-]+\./,
      );

      // Sealed, it opens only for its own system.
      const sealed = stored[0]?.token_ciphertext ?? "";
      const box = sealer(BASE.ENDPOINT_KEY);
      expect(box.open(sealed, "health-assist-ivy")).toBe(TOKEN);
      expect(() => box.open(sealed, "another-system")).toThrow();
    } finally {
      for (const spy of spies) spy.mockRestore();
    }
  });
});

describe("the console's Integrations page", () => {
  it("lets a member read their organisation's systems, and only theirs", async () => {
    const t = await setUp();
    const own = await t.request("/api/app/orgs/health-assist/systems", { cookie: t.member });
    expect(own.status).toBe(200);
    expect((own.json() as System[]).map((s) => s.id)).toEqual(["health-assist-ivy"]);
    const other = await t.request("/api/app/orgs/bank-assist/systems", { cookie: t.member });
    expect(other.status).toBe(403);
  });

  it("lets an admin add a system and an endpoint, which waits for the architect", async () => {
    const t = await setUp();
    const added = await t.request("/api/app/orgs/health-assist/systems", {
      method: "POST",
      body: { name: "Claims triage" },
      cookie: t.admin,
    });
    expect(added.status).toBe(201);
    const { id } = added.json() as System;
    const set = await t.request(`/api/app/orgs/health-assist/systems/${id}/endpoint`, {
      method: "PUT",
      body: endpoint(),
      cookie: t.admin,
    });
    expect((set.json() as System).endpoint).toMatchObject({
      status: "pending",
      addedBy: "Priya Natarajan",
    });
    // The architect sees it waiting, and approves it from the desk.
    const desk = (await t
      .request("/api/desk/systems", { cookie: t.architect })
      .then((r) => r.json())) as System[];
    expect(desk.find((s) => s.id === id)?.endpoint?.status).toBe("pending");
  });

  it("refuses a member's changes, and an admin's in an organisation they only belong to", async () => {
    const t = await setUp();
    const asMember = await t.request("/api/app/orgs/health-assist/systems", {
      method: "POST",
      body: { name: "Nope" },
      cookie: t.member,
    });
    expect(asMember.status).toBe(403);
    // Priya is an admin of health-assist but only a member of bank-assist.
    const elsewhere = await t.request("/api/app/orgs/bank-assist/systems", {
      method: "POST",
      body: { name: "Nope" },
      cookie: t.admin,
    });
    expect(elsewhere.status).toBe(403);
  });

  it("won't reach another organisation's system through its own", async () => {
    const t = await setUp();
    const added = await t.request("/api/desk/systems", {
      method: "POST",
      body: { org: "bank-assist", name: "Bank agent" },
      cookie: t.architect,
    });
    const { id } = added.json() as System;
    const response = await t.request(`/api/app/orgs/health-assist/systems/${id}/endpoint`, {
      method: "PUT",
      body: endpoint(),
      cookie: t.admin,
    });
    expect(response.status).toBe(404);
  });
});

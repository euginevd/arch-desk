// AI systems and their sources (#47): a GitHub repository read through the app installed on it,
// and a test endpoint whose token is sealed and never shown again. The reviewer approves each
// endpoint; a project team can add one, and it waits for them.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createApp } from "./app.ts";
import { loadConfig } from "./config.ts";
import { sealer } from "./crypto.ts";
import { githubApp } from "./github.ts";
import type { GoLivePage } from "./go-live-pages.ts";
import type { System } from "./systems.ts";
import { fakeGitHub, testDb } from "./testing.ts";
import { signDesign } from "./testing-go-live.ts";

const ORIGIN = "http://localhost:5173";
const BASE = {
  ENVIRONMENT: "local",
  SESSION_KEY: "s".repeat(64),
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
    "example/claims-assistant": {
      installation: 77,
      refs: { main: COMMIT },
      files: ["README.md"],
      readme: "# Claims assistant",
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
  const signIn = async (account: string) => {
    const response = await app.request("/api/work/test-sign-in", {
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
    architect: await signIn("named-architect"),
    member: await signIn("project-team"),
  };
}

const SYSTEM = "/api/work/testing/systems/member-assistant";
const endpoint = (baseUrl = "http://127.0.0.1:8000") => ({
  baseUrl,
  profile: "claims-assistant",
  token: TOKEN,
});

describe("adding a system as the reviewer", () => {
  it("adds a system, connects the repo and the endpoint, and approves the endpoint", async () => {
    const t = await setUp();
    const { designId } = await signDesign(t.db, "claims-assistant", { name: "Claims assistant" });
    const add = () =>
      t.request("/api/work/testing/systems", {
        method: "POST",
        body: { design: designId },
        cookie: t.architect,
      });
    const added = await add();
    expect(added.status).toBe(201);
    const system = added.json() as System;
    // It takes its name from the design, so nobody types it twice, and a design has one system.
    expect(system).toMatchObject({
      ...{
        orgId: "financial-group",
        name: "Claims assistant",
        designId,
        repo: null,
        endpoint: null,
      },
    });
    expect(system.id).toMatch(/^claims-assistant-[0-9a-f]{6}$/);
    expect((await add()).json()).toMatchObject({ id: system.id });
    const at = `/api/work/testing/systems/${system.id}`;

    const repo = await t.request(`${at}/repo`, {
      method: "PUT",
      body: { repo: "https://github.com/example/claims-assistant", ref: "main" },
      cookie: t.architect,
    });
    expect(repo.status).toBe(200);
    expect((repo.json() as System).repo).toMatchObject({
      fullName: "example/claims-assistant",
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
      profile: "claims-assistant",
      hasToken: true,
      status: "pending",
      addedBy: "Alex",
    });

    const approve = await t.request(`${at}/endpoint/approve`, {
      method: "POST",
      cookie: t.architect,
    });
    expect((approve.json() as System).endpoint).toMatchObject({
      status: "approved",
      approvedBy: "Alex",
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
    await t.request(`${SYSTEM}/endpoint`, { method: "PUT", body: endpoint(), cookie: t.architect });
    await t.request(`${SYSTEM}/endpoint/approve`, { method: "POST", cookie: t.architect });
    const changed = await t.request(`${SYSTEM}/endpoint`, {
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
    await t.request(`${SYSTEM}/endpoint`, { method: "PUT", body: endpoint(), cookie: t.architect });
    await t.request(`${SYSTEM}/repo`, {
      method: "PUT",
      body: { repo: "example/claims-assistant" },
      cookie: t.architect,
    });
    const gone = await t.request(`${SYSTEM}/endpoint`, { method: "DELETE", cookie: t.architect });
    expect((gone.json() as System).endpoint).toBeNull();
    const noRepo = await t.request(`${SYSTEM}/repo`, { method: "DELETE", cookie: t.architect });
    expect((noRepo.json() as System).repo).toBeNull();
    expect(
      (await t.request(`${SYSTEM}/repo`, { method: "DELETE", cookie: t.architect })).status,
    ).toBe(404);
  });
});

describe("refusals", () => {
  it("asks for the GitHub App to be installed on a repo it can't see", async () => {
    const t = await setUp();
    const response = await t.request(`${SYSTEM}/repo`, {
      method: "PUT",
      body: { repo: "euginevd/not-installed" },
      cookie: t.architect,
    });
    expect(response.status).toBe(409);
    expect(response.json()).toEqual({
      error: "Install the GitHub App on euginevd/not-installed first, then connect it again.",
      installUrl: "https://github.com/apps/arcvault-desk/installations/new",
    });
  });

  it("refuses a ref the repo doesn't have, and names that aren't owner/name", async () => {
    const t = await setUp();
    const put = (body: unknown) =>
      t.request(`${SYSTEM}/repo`, { method: "PUT", body, cookie: t.architect });
    expect((await put({ repo: "example/claims-assistant", ref: "nope" })).status).toBe(409);
    expect((await put({ repo: "../etc" })).status).toBe(400);
    expect((await put({ repo: "example/claims-assistant", ref: "../../x" })).status).toBe(400);
  });

  it("can't connect a repo without the GitHub App, or an endpoint without ENDPOINT_KEY", async () => {
    const t = await setUp({ ENDPOINT_KEY: "" }, false);
    const repo = await t.request(`${SYSTEM}/repo`, {
      method: "PUT",
      body: { repo: "example/claims-assistant" },
      cookie: t.architect,
    });
    expect(repo.status).toBe(503);
    const set = await t.request(`${SYSTEM}/endpoint`, {
      method: "PUT",
      body: endpoint(),
      cookie: t.architect,
    });
    expect(set.status).toBe(503);
  });

  it("takes only a bare http(s) origin and a known test profile", async () => {
    const t = await setUp();
    const put = (body: unknown) =>
      t.request(`${SYSTEM}/endpoint`, { method: "PUT", body, cookie: t.architect });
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

  it("is the reviewer's alone to approve", async () => {
    const t = await setUp();
    await t.request(`${SYSTEM}/endpoint`, { method: "PUT", body: endpoint(), cookie: t.architect });
    const asTeam = await t.request(`${SYSTEM}/endpoint/approve`, {
      method: "POST",
      cookie: t.member,
    });
    expect(asTeam.status).toBe(403);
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
      await t.request(`${SYSTEM}/endpoint`, {
        method: "PUT",
        body: endpoint(),
        cookie: t.architect,
      });
      await t.request(`${SYSTEM}/endpoint/approve`, { method: "POST", cookie: t.architect });
      const { designId } = await signDesign(t.db);
      const add = { method: "POST", body: { design: designId }, cookie: t.member };
      const { id } = (await t.request("/api/work/testing/systems", add)).json() as System;
      const own = await t.request(`/api/work/testing/systems/${id}/endpoint`, {
        method: "PUT",
        body: endpoint(),
        cookie: t.member,
      });
      expect(own.status).toBe(200);
      for (const cookie of [t.member, t.architect]) {
        await t.request("/api/work/testing/board", { cookie });
        await t.request(`/api/work/testing/designs/${designId}`, { cookie });
      }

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
      expect(box.open(sealed, "member-assistant")).toBe(TOKEN);
      expect(() => box.open(sealed, "another-system")).toThrow();
    } finally {
      for (const spy of spies) spy.mockRestore();
    }
  });
});

describe("a project team's systems", () => {
  it("lets a project team add a system and an endpoint, which waits for the reviewer", async () => {
    const t = await setUp();
    const { designId } = await signDesign(t.db);
    const added = await t.request("/api/work/testing/systems", {
      method: "POST",
      body: { design: designId },
      cookie: t.member,
    });
    expect(added.status).toBe(201);
    const { id } = added.json() as System;
    const set = await t.request(`/api/work/testing/systems/${id}/endpoint`, {
      method: "PUT",
      body: endpoint(),
      cookie: t.member,
    });
    expect((set.json() as System).endpoint).toMatchObject({
      status: "pending",
      addedBy: "Sam",
    });
    // The reviewer sees it waiting, and approves it.
    const seen = await t.request(`/api/work/testing/designs/${designId}`, { cookie: t.architect });
    expect(seen.json() as GoLivePage).toMatchObject({
      stage: { key: "approve-endpoint", waitingOn: "architect" },
      system: { id, endpoint: { status: "pending" } },
    });
  });

  it("starts only from a signed design", async () => {
    const t = await setUp();
    const { designId } = await signDesign(t.db);
    await t.db.query("ALTER TABLE decision_records DISABLE TRIGGER ALL");
    await t.db.query("DELETE FROM decision_records");
    for (const design of [designId, "D-9999"]) {
      const response = await t.request("/api/work/testing/systems", {
        method: "POST",
        body: { design },
        cookie: t.member,
      });
      expect(response.status, design).toBe(404);
    }
  });

  it("says another organisation's system isn't there, to every role", async () => {
    const t = await setUp();
    await t.db.query("INSERT INTO organisations (id, name) VALUES ('other-org', 'Other')");
    await t.db.query(
      "INSERT INTO ai_systems (id, org_id, name) VALUES ('other-agent', 'other-org', 'Agent')",
    );
    for (const cookie of [t.member, t.architect]) {
      const response = await t.request("/api/work/testing/systems/other-agent/endpoint", {
        method: "PUT",
        body: endpoint(),
        cookie,
      });
      expect(response.status).toBe(404);
    }
    const start = await t.request("/api/work/testing/reviews", {
      method: "POST",
      body: { system: "other-agent" },
      cookie: t.architect,
    });
    expect(start.status).toBe(404);
  });
});

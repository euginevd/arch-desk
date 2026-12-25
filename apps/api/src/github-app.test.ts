// Connect GitHub: making the organisation's own app, picking the repo, then reading it.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "./db.ts";
import type { NextStep } from "./github-app.ts";
import { type FakeRepo, fakeGitHub, testDb } from "./testing.ts";
import { workApp } from "./testing-work.ts";

const REPO = "example-org/rules";
const RULE = `---
id: STD-950
name: Doors are locked
owner: Head of buildings
type: standard
strength: must
---

Every door is locked.

Why: an open door lets anyone in.
Passes: each door has a lock.
Fails: the back door has no lock.
`;
const repos: Record<string, FakeRepo> = {};
let gh: Awaited<ReturnType<typeof fakeGitHub>>;
beforeAll(async () => {
  gh = await fakeGitHub(repos);
});
afterAll(() => gh.close());

let db: Db;
let call: ReturnType<typeof workApp>["call"];
beforeEach(async () => {
  const blank = { refs: { trunk: "a".repeat(40) }, files: [], readme: null };
  repos[REPO] = { ...blank, installation: null, contents: { "standards/std-950.md": RULE } };
  repos["someone/rules"] = { ...blank, installation: null };
  db = await testDb();
  ({ call } = workApp(db, null, gh.apiUrl, { ENDPOINT_KEY: "e".repeat(64) }));
});
afterEach(() => db.close());

const next = async (account?: string) =>
  (await call<NextStep>("p-jordan", "POST", "/rules/github", { account })).body;
async function create(account?: string) {
  const step = await next(account);
  if (step.step !== "create") throw new Error("It didn't ask for an app");
  return { ...step, state: new URL(step.url).searchParams.get("state") ?? "" };
}
const made = (state: string, code = gh.create(), who = "p-jordan") =>
  call(who, "POST", "/rules/github/app", { code, state });

describe("Connect GitHub", () => {
  it("makes the app, picks the repo, then reads it", async () => {
    // Nobody types a repo. It's their own account, unless they name a company's.
    expect(new URL((await create()).url).pathname).toBe("/settings/apps/new");
    const step = await create("Example-Org");
    expect(new URL(step.url).pathname).toBe("/organizations/example-org/settings/apps/new");
    const manifest = JSON.parse(step.manifest) as Record<string, unknown>;
    expect(manifest).toMatchObject({
      public: false,
      default_permissions: { contents: "read", metadata: "read" },
      redirect_url: "http://localhost:5173/admin?github=created",
      setup_url: "http://localhost:5173/admin?github=installed",
    });
    expect(String(manifest["name"]).length).toBeLessThanOrEqual(34);

    const done = await made(step.state);
    expect(done.status).toBe(200);
    expect(done.body["url"]).toMatch(/\/apps\/arch-desk-example\/installations\/new$/);
    // The key is sealed where it's kept, and nothing sends it back.
    expect(done.text).not.toContain("PRIVATE KEY");
    const { rows } = await db.query<{ sealed_key: string }>("SELECT * FROM github_apps");
    expect(JSON.stringify(rows)).not.toContain("PRIVATE KEY");
    expect(JSON.stringify(rows)).not.toContain("not kept");

    expect(await next()).toMatchObject({ step: "install" });
    Object.assign(repos[REPO] ?? {}, { installation: 88 });
    // It says which repo they picked, and what its main branch is called.
    expect(await next()).toMatchObject({
      step: "choose",
      repos: [{ name: REPO, branch: "trunk" }],
    });
    expect(gh.tokenRequests.at(-1)).toEqual({ permissions: { metadata: "read" } });
    expect(
      (await call("p-jordan", "PUT", "/rules/connection", { repo: REPO, branch: "trunk" })).body,
    ).toMatchObject({ access: "app" });
    expect((await call("p-jordan", "POST", "/rules/sync")).status).toBe(201);
    expect(gh.tokenRequests.at(-1)).toEqual({
      repositories: ["rules"],
      permissions: { contents: "read", metadata: "read" },
    });
  });

  it("starts again when the app was deleted, or for another account", async () => {
    await made((await create()).state);
    const other = await next("someone");
    expect(other).toMatchObject({ step: "create" });
    expect("url" in other && new URL(other.url).pathname).toBe("/settings/apps/new");
    gh.remove();
    expect(await next()).toMatchObject({ step: "create" });
  });

  it("asks for a new app once the key that seals it has changed", async () => {
    await made((await create()).state);
    ({ call } = workApp(db, null, gh.apiUrl, { ENDPOINT_KEY: "f".repeat(64) }));
    expect(await next()).toMatchObject({ step: "create" });
  });

  it("takes GitHub's answer only from whoever asked, and only once", async () => {
    const { state } = await create();
    await db.query(
      "INSERT INTO person_roles (person_id, org_id, role) VALUES ('p-alex', 'financial-group', 'administrator')",
    );
    expect((await made(state, gh.create(), "p-alex")).status).toBe(409);
    expect((await made("made-up")).status).toBe(409);
    const code = gh.create();
    expect((await made(state, code)).status).toBe(200);
    expect((await made(state, code)).status).toBe(409);
  });

  it("says when GitHub has no such account", async () => {
    const answer = await call("p-jordan", "POST", "/rules/github", { account: "nobody-here" });
    expect(answer).toMatchObject({ status: 409 });
    expect(answer.body["error"]).toMatch(/no account called nobody-here/);
  });

  it("uses the same app again after the demo is reset, or the connection is removed", async () => {
    ({ call } = workApp(db, null, gh.apiUrl, { ENDPOINT_KEY: "e".repeat(64), DEMO: "true" }));
    await made((await create()).state);
    Object.assign(repos[REPO] ?? {}, { installation: 88 });
    const connect = () =>
      call("p-jordan", "PUT", "/rules/connection", { repo: REPO, branch: "trunk" });
    const setUp = async () => (await call("p-jordan", "GET", "/rules")).body;
    expect((await connect()).status).toBe(200);

    expect((await call("p-jordan", "DELETE", "/rules/connection")).status).toBe(204);
    expect(await setUp()).toMatchObject({ connection: null, gitHubAccount: "example-org" });
    expect((await call("p-jordan", "DELETE", "/rules/connection")).status).toBe(409);
    expect(await next()).toMatchObject({ step: "choose", repos: [{ name: REPO }] });
    expect((await connect()).status).toBe(200);

    const reset = await call("p-jordan", "POST", "/settings/demo/reset", { confirm: "reset" });
    expect(reset.status).toBe(204);
    expect(await setUp()).toMatchObject({ connection: null, gitHubAccount: "example-org" });
    expect(await next()).toMatchObject({ step: "choose", repos: [{ name: REPO }] });
    expect((await connect()).status).toBe(200);
    expect((await call("p-jordan", "POST", "/rules/sync")).status).toBe(201);
  });
});

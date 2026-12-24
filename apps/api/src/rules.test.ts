// An organisation's own rules (#80): read from its Git repo, saved as numbered versions, and used
// by reviews only once published. Every rule here is made up.
import { gapsIn, RulesVersionSchema } from "@arch-desk/schemas";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "./app.ts";
import { loadConfig } from "./config.ts";
import type { Db } from "./db.ts";
import { githubApp, publicGitHub } from "./github.ts";
import { type RulesDeps, type RulesVersionDetail, rules, syncRules } from "./rules.ts";
import { type FakeRepo, fakeGitHub, testDb } from "./testing.ts";

const ORIGIN = "http://localhost:5173";
const REPO = "example-org/rules";
const OPEN = "example-org/open-rules";
const ORG = "health-assist";
const AT = "/api/work/rules";
const sha = (digit: string) => digit.repeat(40);

const rule = (id: string, text = "Every door is locked.", type = "standard") => `---
id: ${id}
name: Rule ${id}
owner: Head of buildings
type: ${type}
strength: must
---

${text}

Why: an open door lets anyone in.
Passes: each door has a lock.
Fails: the back door has no lock.
`;
const FILES = {
  "README.md": "Our rules",
  "standards/std-950.md": rule("STD-950"),
  "standards/std-951.md": rule("STD-951"),
};

const repos: Record<string, FakeRepo> = {};
/** What a push to the repo does: a new commit, with these files. */
function push(name: string, commit: string, contents: Record<string, string>) {
  Object.assign(repos[name] ?? {}, { refs: { main: commit }, contents, links: undefined });
}

let gh: Awaited<ReturnType<typeof fakeGitHub>>;
beforeAll(async () => {
  gh = await fakeGitHub(repos);
});
afterAll(() => gh.close());

let db: Db;
beforeEach(async () => {
  const blank = { refs: { main: sha("a") }, files: [], readme: null, contents: FILES };
  repos[REPO] = { ...blank, installation: 88 };
  repos[OPEN] = { ...blank, installation: null, public: true };
  gh.rawReads.length = 0;
  db = await testDb();
  // One person who can connect, publish and read. Who can't is in work-routes.test.ts.
  await db.query(
    "INSERT INTO person_roles (person_id, org_id, role) VALUES ('p-jordan', $1, 'rules_owner')",
    [ORG],
  );
});
afterEach(() => db.close());

async function setUp({ withApp = true } = {}) {
  const config = loadConfig({
    ENVIRONMENT: "local",
    SESSION_KEY: "s".repeat(64),
    COOKIE_SECURE: "false",
    DATABASE_URL: "postgres://not-used-in-tests",
    LOCAL_SIGN_IN: "true",
    GITHUB_API_URL: gh.apiUrl,
    // The one repo that's read with no app.
    SAMPLE_RULES_REPO: OPEN,
  });
  const github = withApp ? githubApp({ ...gh, slug: "arcvault-desk" }) : null;
  const app = createApp(config, db, null, github);
  const signedIn = await app.request("/api/work/test-sign-in", {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: ORIGIN },
    body: JSON.stringify({ account: "administrator" }),
  });
  const cookie = (signedIn.headers.get("set-cookie") ?? "").split(";")[0] ?? "";
  const call = async (method: string, path: string, body?: unknown, as = cookie) => {
    const response = await app.request(path.startsWith("/") ? path : `${AT}/${path}`, {
      method,
      headers: { "Content-Type": "application/json", Origin: ORIGIN, Cookie: as },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: response.status, body: (await response.json()) as Record<string, unknown> };
  };
  const connect = (repo = REPO, branch = "main") => call("PUT", "connection", { repo, branch });
  const deps: RulesDeps = {
    rules: rules(db),
    github: () => Promise.resolve(github),
    publicGitHub: publicGitHub({ apiUrl: gh.apiUrl }),
  };
  return { call, connect, deps, data: deps.rules };
}

const auditOf = async () =>
  (
    await db.query<{ actor_id: string; org_id: string; action: string; detail: unknown }>(
      "SELECT actor_id, org_id, action, detail FROM audit_log WHERE action LIKE 'rules.%' ORDER BY id",
    )
  ).rows;

describe("from a change in Git to the rules a review uses", () => {
  it("loads each commit as the next version, and uses it only once it's published", async () => {
    const t = await setUp();
    expect((await t.connect(`https://github.com/${REPO}.git`)).body).toMatchObject({
      repo: REPO,
      branch: "main",
      access: "app",
      connectedBy: "Jordan Lee",
      lastSyncedAt: null,
    });
    expect((await t.call("GET", "published")).status).toBe(404);

    const first = await t.call("POST", "sync");
    expect(first.status).toBe(201);
    expect(first.body).toMatchObject({
      isNew: true,
      version: { number: 1, commit: sha("a"), status: "draft", ruleCount: 2, problems: [] },
    });
    // Loaded, but nobody has published it.
    expect(await t.data.inUse(ORG)).toBeNull();

    const published = await t.call("POST", "versions/1/publish");
    expect(published.body).toMatchObject({ status: "published", publishedBy: "Jordan Lee" });
    const review = await t.data.inUse(ORG);
    expect(RulesVersionSchema.parse(review?.version)).toMatchObject({
      source: REPO,
      version: 1,
      commit: sha("a"),
    });

    // A rule changes in Git: one new version, and reviews stay on the one before it.
    push(REPO, sha("b"), {
      "standards/std-950.md": rule("STD-950", "Every door and window is locked."),
      "patterns/pat-950.md": rule("PAT-950", "Use the approved lock.", "pattern"),
    });
    expect((await t.call("POST", "sync")).body).toMatchObject({
      isNew: true,
      version: { number: 2, status: "draft" },
    });
    expect((await t.data.inUse(ORG))?.version.version).toBe(1);
    expect((await t.call("GET", "versions/2/diff?from=1")).body).toEqual({
      added: ["PAT-950"],
      changed: ["STD-950"],
      removed: ["STD-951"],
    });

    expect((await t.call("POST", "versions/2/publish")).status).toBe(200);
    expect((await t.call("GET", "published")).body).toMatchObject({
      version: { source: REPO, version: 2, commit: sha("b") },
      rules: [{ id: "PAT-950" }, { id: "STD-950", text: "Every door and window is locked." }],
    });
    const list = (await t.call("GET", AT)).body;
    expect(list.versions).toMatchObject([
      { number: 2, status: "published" },
      { number: 1, status: "superseded", publishedBy: "Jordan Lee" },
    ]);
    // An old review can still be checked against the rules of its day.
    expect((await t.call("GET", "versions/1")).body).toMatchObject({
      rules: [{ id: "STD-950", text: "Every door is locked." }, { id: "STD-951" }],
    });

    expect(await auditOf()).toMatchObject([
      { action: "rules.connect", detail: { repo: REPO, commit: sha("a"), access: "app" } },
      { action: "rules.load", detail: { version: 1, status: "draft", rules: 2 } },
      { action: "rules.publish", detail: { version: 1, replaces: null } },
      { action: "rules.load", detail: { version: 2, status: "draft" } },
      { action: "rules.publish", detail: { version: 2, replaces: 1 } },
    ]);
    expect(
      (await auditOf()).every((row) => row.actor_id === "p-jordan" && row.org_id === ORG),
    ).toBe(true);
    // Read only, and for the one repo.
    expect(gh.tokenRequests.at(-1)).toEqual({
      repositories: ["rules"],
      permissions: { contents: "read", metadata: "read" },
    });
  });

  it("makes no new version for the same commit, and notes that it checked", async () => {
    const t = await setUp();
    await t.connect();
    await t.call("POST", "sync");
    const again = await t.call("POST", "sync");
    expect(again.status).toBe(200);
    expect(again.body).toMatchObject({ isNew: false, version: { number: 1 } });
    expect(await t.data.versions(ORG)).toHaveLength(1);
    expect((await t.data.connection(ORG))?.lastSyncedAt).not.toBeNull();
  });

  it("goes back to old rules through Git, as a new version", async () => {
    const t = await setUp();
    await t.connect();
    for (const commit of ["a", "b", "a"]) {
      push(REPO, sha(commit), FILES);
      await t.call("POST", "sync");
    }
    expect((await t.data.versions(ORG)).map((v) => [v.number, v.commit])).toEqual([
      [3, sha("a")],
      [2, sha("b")],
      [1, sha("a")],
    ]);
    expect((await t.call("POST", "versions/2/publish")).status).toBe(200);
    expect((await t.call("POST", "versions/2/publish")).body.error).toMatch(/already in use/);
    expect((await t.call("POST", "versions/1/publish")).body.error).toMatch(/older than version 2/);
    expect((await t.call("POST", "versions/3/publish")).status).toBe(200);
    expect((await t.call("POST", "versions/2/publish")).body.error).toMatch(
      /load those files again/,
    );
  });
});

describe("a version with a broken file", () => {
  it("is saved with its problems, and can't be published", async () => {
    const t = await setUp();
    await t.connect();
    await t.call("POST", "sync");
    await t.call("POST", "versions/1/publish");
    push(REPO, sha("b"), {
      ...FILES,
      "standards/std-951.md": rule("STD-951").replace(/^Why:.*\n/m, ""),
      "standards/linked.md": "../../elsewhere.md",
    });
    Object.assign(repos[REPO] ?? {}, { links: ["standards/linked.md"] });

    const loaded = await t.call("POST", "sync");
    expect(loaded.body.version).toMatchObject({
      number: 2,
      status: "broken",
      ruleCount: 1,
      problems: [
        "standards/linked.md: This is a link or a special file. Use a plain file.",
        'standards/std-951.md: The "Why:" line is missing or empty.',
      ],
    });
    const refused = await t.call("POST", "versions/2/publish");
    expect(refused.status).toBe(409);
    expect(refused.body).toMatchObject({ reason: "broken" });
    expect((await t.call("GET", "versions/2/diff?from=1")).status).toBe(409);
    expect((await t.data.inUse(ORG))?.version.version).toBe(1);

    // The database refuses it too, whatever the code does.
    await expect(
      db.query(
        `UPDATE rules_versions SET status = 'published', published_by = 'p-jordan', published_at = now()
          WHERE number = 2`,
      ),
    ).rejects.toThrow(/never changes/);

    // Fixed in Git, it loads as the next version.
    push(REPO, sha("c"), FILES);
    expect((await t.call("POST", "sync")).body.version).toMatchObject({
      number: 3,
      status: "draft",
    });
    expect((await t.call("POST", "versions/3/publish")).status).toBe(200);
  });
});

describe("what's saved", () => {
  it("never changes, and is never deleted", async () => {
    const t = await setUp();
    await t.connect();
    await t.call("POST", "sync");
    for (const sql of [
      "UPDATE rules_versions SET rules = '[]'",
      "UPDATE rules_versions SET commit_sha = repeat('f', 40)",
      `UPDATE rules_versions SET rules = '[]', status = 'published', published_by = 'p-jordan',
              published_at = now()`,
      "DELETE FROM rules_versions",
      "TRUNCATE rules_versions CASCADE",
    ]) {
      await expect(db.query(sql), sql).rejects.toThrow(/never changes/);
    }
    await t.call("POST", "versions/1/publish");
    await expect(db.query("UPDATE rules_versions SET status = 'draft'")).rejects.toThrow();
  });

  it("keeps each organisation's rules apart", async () => {
    const t = await setUp();
    await t.connect();
    await t.call("POST", "sync");
    await t.call("POST", "versions/1/publish");
    expect(await t.data.inUse("bank-assist")).toBeNull();
    expect(await t.data.connection("bank-assist")).toBeNull();
    expect(await t.data.versions("bank-assist")).toEqual([]);
    expect(await t.data.version("bank-assist", 1)).toBeNull();
  });

  it("refuses a load when someone else's finished first", async () => {
    const t = await setUp();
    await t.connect();
    const source = await t.data.source(ORG);
    if (!source) throw new Error("Not connected");
    await syncRules(t.deps, { orgId: ORG, byId: "p-jordan" });
    await expect(
      t.data.save(ORG, source, sha("b"), 0, { rules: [], problems: ["x"] }, "p-jordan"),
    ).rejects.toMatchObject({ reason: "changed-meanwhile" });
    expect(await t.data.versions(ORG)).toHaveLength(1);
  });
});

describe("the list of systems", () => {
  const TIDE =
    "---\nname: Tide tables\ncode: TID\nowner:\nyearly-cost: 120000\n---\n\nSays when.\n";

  it("loads in the same sync and version as the rules, and flags a system with no owner", async () => {
    push(REPO, sha("b"), { ...FILES, "systems/tide.md": TIDE, "systems/bad.md": "nothing" });
    const t = await setUp();
    await t.connect();
    expect((await t.call("POST", "sync")).body.version).toMatchObject({
      number: 1,
      // A system file that can't be read never holds up the rules.
      status: "draft",
      problems: [],
      systemCount: 1,
    });
    const { systems, problems } = await t.data.systems(ORG, 1);
    expect(systems).toMatchObject([{ code: "TID", owner: null, yearlyCost: 120_000 }]);
    expect(systems.map(gapsIn)).toEqual([["owner", "endOfLife"]]);
    expect(problems).toEqual([expect.stringContaining("systems/bad.md")]);
    // Its words are sealed, like a design's.
    const { rows } = await db.query<{ n: number }>(
      "SELECT count(*)::int AS n FROM rules_versions WHERE systems::text LIKE '%Tide%'",
    );
    expect(rows[0]?.n).toBe(0);
    // A later list is a new version, and the old one keeps its own.
    push(REPO, sha("c"), { ...FILES, "systems/tide.md": TIDE.replace("owner:", "owner: Kim") });
    await t.call("POST", "sync");
    expect((await t.data.systems(ORG, 2)).systems[0]?.owner).toBe("Kim");
    expect((await t.data.systems(ORG, 1)).systems[0]?.owner).toBeNull();
    await expect(db.query("UPDATE rules_versions SET systems = '[]'")).rejects.toThrow("never");
  });

  it("works with no systems/ folder", async () => {
    const t = await setUp();
    await t.connect();
    expect((await t.call("POST", "sync")).body.version).toMatchObject({ systemCount: 0 });
    expect(await t.data.systems(ORG, 1)).toEqual({ systems: [], problems: [] });
  });

  it("reads the list for a version loaded before arch-desk did", async () => {
    const t = await setUp();
    await t.connect();
    const source = await t.data.source(ORG);
    if (!source) throw new Error("Not connected");
    await t.data.save(ORG, source, sha("a"), 0, { rules: [], problems: ["x"] }, "p-jordan");
    expect(await syncRules(t.deps, { orgId: ORG, byId: "p-jordan" })).toMatchObject({
      isNew: false,
    });
    push(REPO, sha("a"), { ...FILES, "systems/tide.md": TIDE });
    expect(await syncRules(t.deps, { orgId: ORG, byId: "p-jordan" })).toEqual({
      number: 2,
      isNew: true,
    });
  });
});

describe("the connection", () => {
  it("reads the sample with no app and no token", async () => {
    const t = await setUp({ withApp: false });
    expect((await t.connect(OPEN)).body).toMatchObject({ repo: OPEN, access: "public" });
    expect((await t.call("POST", "sync")).body.version).toMatchObject({
      repo: OPEN,
      status: "draft",
      ruleCount: 2,
    });
  });

  it("takes the sample's files from the file host, which spares the hourly limit", async () => {
    const { reader } = await publicGitHub({
      apiUrl: gh.apiUrl,
      rawUrl: `${gh.apiUrl}/raw`,
    }).rules(OPEN, "main");
    expect(await reader.read("standards/std-950.md")).toBe(FILES["standards/std-950.md"]);
    expect(gh.rawReads).toEqual(["standards/std-950.md"]);
  });

  it("reads nothing else without the app, even a public repo", async () => {
    const t = await setUp({ withApp: false });
    repos["example-org/public"] = { ...repos[OPEN], installation: null } as FakeRepo;
    expect((await t.connect("example-org/public")).body).toMatchObject({ reason: "no-access" });
    delete repos["example-org/public"];
  });

  it("says what to do when it can't read the repo", async () => {
    const t = await setUp();
    expect(await t.connect("example-org/missing")).toMatchObject({
      status: 409,
      body: {
        reason: "no-access",
        error: expect.stringContaining("Press Connect with GitHub") as string,
      },
    });
    expect(await t.connect(REPO, "nope")).toMatchObject({
      status: 409,
      body: { reason: "no-branch" },
    });
    expect(await t.connect(OPEN, "nope")).toMatchObject({
      status: 409,
      body: { reason: "no-branch" },
    });
    Object.assign(repos[OPEN] ?? {}, { limited: true });
    expect(await t.connect(OPEN)).toMatchObject({ status: 503, body: { reason: "try-later" } });
    expect((await t.connect("not a repo")).status).toBe(400);
    expect((await t.connect(REPO, "../x")).status).toBe(400);
    expect(await t.data.connection(ORG)).toBeNull();
    expect(await auditOf()).toEqual([]);
  });

  it("saves no version when it can no longer open the repo", async () => {
    const t = await setUp();
    await t.connect();
    Object.assign(repos[REPO] ?? {}, { installation: 99 });
    expect((await t.call("POST", "sync")).body).toMatchObject({ reason: "no-access" });
    expect(await t.data.versions(ORG)).toEqual([]);
  });

  it("keeps the published version when the repo changes", async () => {
    const t = await setUp();
    await t.connect();
    await t.call("POST", "sync");
    await t.call("POST", "versions/1/publish");
    await t.connect(OPEN);
    // The same commit in a different repo is still a new version.
    const next = (await t.call("POST", "sync")).body.version as RulesVersionDetail;
    expect(next).toMatchObject({ number: 2, repo: OPEN, commit: sha("a"), status: "draft" });
    expect((await t.data.inUse(ORG))?.version).toMatchObject({ source: REPO, version: 1 });
  });

  it("needs a sign-in, a connected repo and a real version", async () => {
    const t = await setUp();
    expect((await t.call("GET", AT, undefined, "")).status).toBe(401);
    expect((await t.call("POST", "sync")).body).toMatchObject({ reason: "not-connected" });
    for (const number of ["1", "0", "x", "99999999999"]) {
      expect((await t.call("GET", `versions/${number}`)).status).toBe(404);
      expect((await t.call("POST", `versions/${number}/publish`)).status).toBe(404);
    }
    expect((await t.call("GET", "versions/1/diff")).status).toBe(400);
  });
});

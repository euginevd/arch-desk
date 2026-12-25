// The Rules page and a new version of the rules (#97), from a repo that was never connected
// to a review that uses it. Every rule here is made up.
import * as good from "@arch-desk/schemas/samples";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "./db.ts";
import { designs } from "./designs.ts";
import { githubApp } from "./github.ts";
import { type FakeRepo, fakeGitHub, oldArchitect, testDb } from "./testing.ts";
import { workCaller } from "./testing-work.ts";

const ORG = "health-assist";
const REPO = "example-org/rules";
const sha = (digit: string) => digit.repeat(40);
const rule = (id: string, text: string, type = "standard") => `---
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

const repos: Record<string, FakeRepo> = {};
const push = (commit: string, contents: Record<string, string>) => {
  repos[REPO] = {
    installation: 88,
    refs: { main: commit },
    files: [],
    readme: null,
    contents,
  };
};
let gh: Awaited<ReturnType<typeof fakeGitHub>>;
beforeAll(async () => {
  gh = await fakeGitHub(repos);
});
afterAll(() => gh.close());

let db: Db;
let call: ReturnType<typeof workCaller>;
beforeEach(async () => {
  db = await testDb();
  call = workCaller(db, githubApp({ ...gh, slug: "arch-desk" }), gh.apiUrl);
  push(sha("a"), {
    "standards/std-950.md": rule("STD-950", "Every door is locked."),
    "standards/std 951.md": rule("STD-951", "Every window is locked."),
  });
  // A second team, so there's a design Sam can't see.
  await db.query(
    "INSERT INTO people (id, name, email) VALUES ('p-ana', 'Ana Silva', 'ana@example.org')",
  );
  await db.query(`INSERT INTO person_roles VALUES ('p-ana', '${ORG}', 'project_team')`);
  await db.query(
    `INSERT INTO project_teams (id, org_id, name) VALUES ('rooms', '${ORG}', 'Rooms')`,
  );
  await db.query("INSERT INTO project_team_members VALUES ('rooms', 'p-ana')");
});
afterEach(() => db.close());

/** The administrator connects and syncs, and the rules owner publishes. */
async function connected() {
  await call("p-jordan", "PUT", "/rules/connection", { repo: REPO });
  await call("p-jordan", "POST", "/rules/sync");
  await call("p-mei", "POST", "/rules/versions/1/publish");
}

/** A design whose review was handed both rules, and broke STD-950. */
async function reviewed(teamId: string, byId: string, status: "open" | "fixed" = "open") {
  const store = designs(db);
  const at = await store.submit(
    ORG,
    { name: `A design of ${teamId}`, teamId, aiSystem: false },
    { ...good.design, missing: [], files: [], byId },
  );
  const review = await store.startReview(ORG, at.id, 1, {
    source: REPO,
    version: 1,
    commit: sha("a"),
    loadedAt: "2026-12-23T00:00:00Z",
  });
  const brief = good.review.briefs[0];
  if (!brief) throw new Error("The sample has no brief");
  // Two architects had the same rule, and it's still one review.
  await store.progress(review.id, {
    briefs: [
      { ...brief, rules: ["STD-950", "STD-951"] },
      { ...brief, rules: ["STD-950"] },
    ],
  });
  const { conditions, draftedBy, draftedAt, openPoints, result, summary, tradeOffs } =
    good.decision;
  const fixedAt = status === "fixed" ? "2026-12-22T00:00:00Z" : null;
  await store.draft(review, [{ ...good.finding, rule: "STD-950", status, fixedAt }], {
    ...{ conditions, draftedBy, draftedAt, openPoints, result, summary, tradeOffs },
    agents: ["security-architect@1.0.0"],
    models: ["a-model"],
  });
  return { design: at.id, review: review.id };
}

describe("uploaded standards", () => {
  it("load as a version, with no links to a repo, and can't be synced", async () => {
    const send = (text: string) => {
      const form = new FormData();
      form.append("files", new File([text], "std-960.md"));
      form.append("path", "ours/std-960.md");
      return call("p-jordan", "POST", "/rules/upload", form);
    };
    const words = `---\nid: STD-960\nname: Doors\nowner: Buildings\ntype: standard\nstrength: must\n---\n\nLock them.\n\nWhy: a.\nPasses: b.\nFails: c.\n`;
    expect(await send(words)).toMatchObject({
      status: 201,
      body: { isNew: true, version: { number: 1, repo: "Uploaded files", status: "draft" } },
    });
    expect(await send(words)).toMatchObject({ status: 200, body: { isNew: false } });
    expect((await call("p-jordan", "POST", "/rules/sync")).status).toBe(409);
    await call("p-jordan", "POST", "/rules/versions/1/publish");
    expect((await call("p-tom", "GET", "/standards")).body).toMatchObject({
      ...{ repo: "Uploaded files", repoLink: null },
      inUse: { number: 1, commitLink: null },
    });
    expect((await call("p-tom", "GET", "/standards/STD-960")).body).toMatchObject({ link: null });
    expect((await call("p-mei", "POST", "/rules/upload", new FormData())).status).toBe(403);
  });
});

describe("a rules repo connected from nothing", () => {
  it("goes from an empty page to rules in use, one role at a time", async () => {
    expect((await call("p-jordan", "GET", "/rules")).body).toEqual({
      connection: null,
      versions: [],
      inUse: null,
      gitHubAccount: null,
    });
    const empty = {
      ...{ repo: null, branch: null, repoLink: null, inUse: null, waiting: null },
      ...{ lastSyncedAt: null, lastTriedAt: null, lastProblem: null },
    };
    expect((await call("p-tom", "GET", "/standards")).body).toEqual({ ...empty, rules: [] });

    expect(await call("p-jordan", "PUT", "/rules/connection", { repo: REPO })).toMatchObject({
      status: 200,
      body: { repo: REPO, branch: "main", access: "app", lastSyncedAt: null },
    });
    expect((await call("p-jordan", "POST", "/rules/sync")).status).toBe(201);
    // Everything in the first version is new.
    expect((await call("p-mei", "GET", "/rules/versions/1/changes")).body).toMatchObject({
      from: null,
      to: 1,
      added: [{ id: "STD-950" }, { id: "STD-951" }],
      changed: [],
      removed: [],
    });
    expect((await call("p-tom", "GET", "/standards")).body).toMatchObject({
      repo: REPO,
      inUse: null,
      waiting: { number: 1, status: "draft", loadedBy: "Jordan Lee", added: 2 },
      rules: [],
    });

    expect((await call("p-mei", "POST", "/rules/versions/1/publish")).status).toBe(200);
    expect((await call("p-tom", "GET", "/standards")).body).toMatchObject({
      repo: REPO,
      branch: "main",
      lastSyncedAt: expect.any(String) as string,
      repoLink: `${gh.apiUrl}/${REPO}`,
      inUse: {
        ...{ number: 1, commit: sha("a"), publishedBy: "Mei Tanaka" },
        commitLink: `${gh.apiUrl}/${REPO}/commit/${sha("a")}`,
      },
      waiting: null,
      rules: [
        {
          ...{ id: "STD-950", name: "Rule STD-950", owner: "Head of buildings" },
          ...{ type: "standard", strength: "must" },
          coverage: { supplied: 0, compliant: 0, nonCompliant: 0, notAssessed: 0, findings: 0 },
        },
        { id: "STD-951" },
      ],
    });
  });

  it("starts the complete designs that were waiting once it's published, and only those", async () => {
    const store = designs(db);
    const waiting = (name: string, missing: "data"[] = []) =>
      store.submit(
        ORG,
        { name, teamId: "claims", aiSystem: false },
        { ...good.design, missing, files: [], byId: "p-tom" },
      );
    const whole = await waiting("Whole");
    await waiting("Part of one", ["data"]);
    const old = await waiting("Text gone");
    await db.exec(`ALTER TABLE design_versions DISABLE TRIGGER USER;
      UPDATE design_versions SET text_deleted_at = now() WHERE design_id = '${old.id}';
      ALTER TABLE design_versions ENABLE TRIGGER USER;`);
    await connected();
    const queued = async () =>
      (await db.query("SELECT design_id, rules_version, status FROM design_reviews")).rows;
    const one = [{ design_id: whole.id, rules_version: 1, status: "queued" }];
    expect(await queued()).toEqual(one);

    // The next version finds nothing left to start.
    push(sha("b"), { "standards/std-950.md": rule("STD-950", "Every gate is locked.") });
    await call("p-mei", "POST", "/rules/sync");
    expect((await call("p-mei", "POST", "/rules/versions/2/publish")).status).toBe(200);
    expect(await queued()).toEqual(one);
  });

  it("keeps a new version waiting until it's published, and reviews keep the old one", async () => {
    await connected();
    push(sha("b"), {
      "standards/std-950.md": rule("STD-950", "Every door and gate is locked."),
      "patterns/pat-950.md": rule("PAT-950", "Use the approved lock.", "pattern"),
    });
    await call("p-mei", "POST", "/rules/sync");

    const send = async () => {
      const form = new FormData();
      form.set("name", "Rooms");
      form.set("aiSystem", "false");
      const text = "## Summary\nA.\n\n## Diagram\nB.\n\n## Data\nC.\n\n## Systems\nD.\n";
      form.append("files", new File([text], "design.md"));
      const { id } = (await call("p-tom", "POST", "/designs", form)).body;
      const { review } = (await call("p-tom", "GET", `/designs/${String(id)}`)).body;
      return (review as { rules: { version: number } }).rules.version;
    };
    expect((await call("p-tom", "GET", "/standards")).body).toMatchObject({
      inUse: { number: 1 },
      waiting: { number: 2, loadedBy: "Mei Tanaka", added: 1, changed: 1, removed: 1 },
      rules: [{ text: "Every door is locked." }, { id: "STD-951" }],
    });
    expect((await call("p-mei", "GET", "/rules/versions/2/changes")).body).toMatchObject({
      from: 1,
      added: [{ id: "PAT-950", type: "pattern" }],
      changed: [
        {
          before: { id: "STD-950", text: "Every door is locked." },
          after: { id: "STD-950", text: "Every door and gate is locked." },
        },
      ],
      removed: [{ id: "STD-951" }],
    });
    expect(await send()).toBe(1);
    // A project team can't publish, and an admin only the first one, in setup. A rules owner can.
    expect((await call("p-jordan", "POST", "/rules/versions/2/publish")).status).toBe(403);
    expect((await call("p-tom", "POST", "/rules/versions/2/publish")).status).toBe(403);
    expect((await call("p-mei", "POST", "/rules/versions/2/publish")).status).toBe(200);
    expect(await send()).toBe(2);
    const { rows } = await db.query<{ rules_version: number }>(
      "SELECT rules_version FROM design_reviews ORDER BY created_at",
    );
    expect(rows.map((row) => row.rules_version)).toEqual([1, 2]);
  });

  it("says when the newer version has problems", async () => {
    await connected();
    push(sha("b"), { "standards/std-950.md": "Not a rule" });
    await call("p-mei", "POST", "/rules/sync");
    expect((await call("p-mei", "GET", "/standards")).body.waiting).toMatchObject({
      ...{ number: 2, status: "broken", problems: 1, added: null },
    });
    expect((await call("p-mei", "GET", "/rules/versions/2/changes")).status).toBe(409);
  });
});

describe("one rule", () => {
  it("counts what each review said about it, and its findings", async () => {
    await connected();
    await reviewed("claims", "p-tom");
    await reviewed("claims", "p-tom", "fixed");
    const old = await reviewed("rooms", "p-ana");
    await db.query(
      "UPDATE decision_records SET created_at = now() - interval '40 days' WHERE review_id = $1",
      [old.review],
    );
    expect((await call("p-mei", "GET", "/standards")).body.rules).toMatchObject([
      {
        id: "STD-950",
        coverage: {
          ...{ supplied: 3, compliant: 0, nonCompliant: 2, unclear: 0, notAssessed: 1 },
          ...{ findingsThisMonth: 1, findings: 2, designs: 2 },
        },
      },
      // Nobody's answer names it, so nothing is claimed.
      { id: "STD-951", coverage: { supplied: 3, notAssessed: 3, findings: 0 } },
    ]);
    const store = designs(db);
    const says = (checked: string) => ({
      ...{ architect: "security-architect", agent: "security-architect@1.0.0" },
      ...{ at: "2026-12-23T00:00:00Z", checked, findings: [] },
    });
    await store.progress(old.review, {
      answers: [
        says("Met: STD-951."),
        says("The parts it read don't say: STD-950, STD-951."),
      ] as Parameters<typeof store.progress>[1]["answers"],
    });
    expect((await call("p-mei", "GET", "/standards")).body.rules).toMatchObject([
      { coverage: { nonCompliant: 2, unclear: 0 } },
      { coverage: { compliant: 1, unclear: 0, notAssessed: 2 } },
    ]);
  });

  it("shows an old architect the records its findings are on, but no unsigned one", async () => {
    const chief = await oldArchitect(db);
    await connected();
    const { review } = await reviewed("claims", "p-tom");
    const found = async (person: string) =>
      (await call(person, "GET", "/standards/STD-950")).body.findings;
    expect(await found("p-alex")).toMatchObject([
      {
        ...{ finding: "F-01", status: "open", standards: 1 },
        decision: { status: "draft" },
        design: { name: "A design of claims", version: 1 },
      },
    ]);
    expect(await found(chief)).toEqual([]);
    expect(await found("p-tom")).toBeNull();
    expect(review).toBeTruthy();
  });

  it("remembers a sync that failed, and the last one that worked", async () => {
    await connected();
    const worked = (await call("p-mei", "GET", "/standards")).body.lastSyncedAt;
    Reflect.deleteProperty(repos, REPO);
    expect((await call("p-jordan", "POST", "/rules/sync")).status).toBe(409);
    const { body } = await call("p-mei", "GET", "/standards");
    expect(body).toMatchObject({ lastSyncedAt: worked, inUse: { number: 1 } });
    expect(body.lastProblem).toContain("can't open");
    push(sha("a"), {});
    await call("p-jordan", "POST", "/rules/sync");
    expect((await call("p-mei", "GET", "/standards")).body.lastProblem).toBeNull();
  });

  it("shows its words, its file in Git, and only the open reviews this person may see", async () => {
    await connected();
    const mine = await reviewed("claims", "p-tom");
    const theirs = await reviewed("rooms", "p-ana");
    const see = async (person: string) =>
      (await call(person, "GET", "/standards/STD-950")).body as {
        openReviews: { design: { id: string } }[] | null;
      };
    const designsOf = async (person: string) =>
      (await see(person)).openReviews?.map((each) => each.design.id).sort();
    expect(await designsOf("p-alex")).toEqual([mine.design, theirs.design].sort());
    expect(await designsOf("p-tom")).toEqual([mine.design]);
    expect(await designsOf("p-ana")).toEqual([theirs.design]);
    // A rules owner and an administrator open no designs, so it isn't an empty list.
    expect((await see("p-mei")).openReviews).toBeNull();
    expect((await see("p-jordan")).openReviews).toBeNull();
    expect(await see("p-tom")).toMatchObject({
      why: "an open door lets anyone in.",
      passes: "each door has a lock.",
      fails: "the back door has no lock.",
      version: 1,
      link: `${gh.apiUrl}/${REPO}/blob/${sha("a")}/standards/std-950.md`,
      openReviews: [{ id: mine.review, status: "drafted", broken: true }],
    });
    const other = (await call("p-tom", "GET", "/standards/STD-951")).body;
    expect(other).toMatchObject({ openReviews: [{ broken: false }] });
    expect(other.link).toContain("/standards/std%20951.md");
    expect((await call("p-tom", "GET", "/standards/STD-999")).status).toBe(404);

    // Decided, it isn't open any more.
    const decision = (await designs(db).decisions(ORG)).find((d) => d.reviewId === mine.review);
    await designs(db).sendBack(ORG, decision?.record.id ?? "", { reasons: "No.", byId: "p-alex" });
    expect(await designsOf("p-tom")).toEqual([]);
  });
});

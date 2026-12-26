// The demo (#99): what stops it opening a real install, and the made-up work it loads.
import { quoteIsIn } from "@arch-desk/checks";
import { type ReviewedDesign, textFor, threatModelSchema } from "@arch-desk/architecture";
import { FindingSchema, RuleSchema } from "@arch-desk/schemas";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "./app.ts";
import { loadConfig } from "./config.ts";
import type { Db } from "./db.ts";
import type { Said } from "./conversation.ts";
import { AML_AGENTS, DEMO_RULES } from "./demo-data.ts";
import { inDays, loadDemoAml, loadDemoThreats, loadDemoWork, NO_MODEL, startDemo } from "./demo.ts";
import { resetDemo } from "./demo-reset.ts";
import { loadDemoGoLive } from "./demo-go-live.ts";
import { designs, type DesignSummary } from "./designs.ts";
import { enrol } from "./enrol.ts";
import { memoryStore } from "./files.ts";
import type { GoLiveRow } from "./go-live-pages.ts";
import type { Home } from "./home.ts";
import { claim } from "./jobs.ts";
import { migrate } from "./db.ts";
import { GO_LIVE_REVIEW } from "./reviews.ts";
import { rules } from "./rules.ts";
import { dropSurnames, OLD_DEMO_ORG, seedDemo } from "./seed.ts";
import { pglite, testDb } from "./testing.ts";
import { sampleRules } from "./testing-designs.ts";
import { workApp, workCaller } from "./testing-work.ts";
import { threatModels } from "./threat-models.ts";

const ORG = "financial-group";
const BASE = {
  ENVIRONMENT: "aws",
  SESSION_KEY: "s".repeat(64),
  DATA_KEY: "k".repeat(64),
  WEB_ORIGINS: "https://desk.example.org",
  DATABASE_URL: "postgres://not-used-in-tests",
};
const DEMO = loadConfig({ ...BASE, DEMO: "true" });
/** What the automated checks run on: made-up designs at every stage. */
const SEEDED = loadConfig({
  ...{ ...BASE, ENVIRONMENT: "local" },
  ...{ LOCAL_SIGN_IN: "true", SEED_DEMO: "true" },
});

let db: Db;
beforeEach(async () => {
  db = await testDb();
});
afterEach(() => db.close());

const count = async (from: string) =>
  (await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${from}`)).rows[0]?.n;

describe("a real install", () => {
  it("won't start with the demo's sign-in or data on, unless the whole install is a demo", () => {
    for (const name of ["LOCAL_SIGN_IN", "SEED_DEMO"]) {
      expect(() => loadConfig({ ...BASE, [name]: "true" })).toThrow(new RegExp(name));
    }
    expect(DEMO).toMatchObject({ LOCAL_SIGN_IN: true, SEED_DEMO: false });
    expect(loadConfig({ ...BASE, DEMO: "" })).toMatchObject({
      DEMO: false,
      LOCAL_SIGN_IN: false,
      SEED_DEMO: false,
    });
  });

  it("never lets made-up designs into an install people use", () => {
    const local = { ...BASE, ENVIRONMENT: "local", SEED_DEMO: "true" };
    expect(() => loadConfig({ ...local, DEMO: "true" })).toThrow(/SEED_DEMO/);
  });

  it("starts empty as a demo: one person for each role, a second sponsor and reviewer, and nothing else", async () => {
    const fresh = pglite();
    await migrate(fresh);
    await startDemo(DEMO, fresh, memoryStore());
    // Again, as every start does.
    await startDemo(DEMO, fresh, memoryStore());
    const { rows } = await fresh.query<{ name: string; roles: string[] }>(
      `SELECT p.name, array_agg(r.role) AS roles FROM people p
         JOIN person_roles r ON r.person_id = p.id GROUP BY p.name ORDER BY p.name`,
    );
    expect(rows).toEqual([
      { name: "Alex", roles: ["named_architect"] },
      { name: "Bridget", roles: ["analyst"] },
      { name: "Grace", roles: ["lead_reviewer"] },
      { name: "Jordan", roles: ["administrator"] },
      { name: "Maeve", roles: ["requester"] },
      { name: "Petra", roles: ["project_manager"] },
      { name: "Priya", roles: ["named_architect"] },
      { name: "Ravi", roles: ["delivery_lead"] },
      { name: "Ruth", roles: ["sponsor"] },
      { name: "Sam", roles: ["project_team"] },
      { name: "Tess", roles: ["sponsor"] },
    ]);
    const on = await fresh.query("SELECT feature FROM org_features");
    expect(on.rows).toEqual([{ feature: "architecture-team" }]);
    for (const table of ["designs", "rules_versions", "reviews", "ai_systems", "audit_log"]) {
      const { rows: found } = await fresh.query(`SELECT 1 FROM ${table}`);
      expect(found, table).toHaveLength(0);
    }
    await fresh.close();
  });

  it.each([
    ["p-grace", "lead_reviewer"],
    ["p-priya", "named_architect"],
  ])("adds %s to a demo from before they were in it, once", async (id, role) => {
    const older = pglite();
    await migrate(older, true);
    await startDemo(DEMO, older, memoryStore());
    const theirs = `FROM person_roles WHERE person_id = '${id}'`;
    await older.query(`DELETE ${theirs}`);
    // Someone removed them, so they stay out.
    await startDemo(DEMO, older, memoryStore());
    expect((await older.query(`SELECT role ${theirs}`)).rows).toEqual([]);
    await older.query("DELETE FROM people WHERE id = $1", [id]);
    await startDemo(DEMO, older, memoryStore());
    expect((await older.query(`SELECT role ${theirs}`)).rows).toEqual([{ role }]);
    await older.close();
  });

  it("starts on an older version's database, which had a second made-up organisation", async () => {
    const older = pglite();
    await migrate(older);
    const add = (id: string, name: string) =>
      older.query("INSERT INTO organisations (id, name) VALUES ($1, $2)", [id, name]);
    await add(OLD_DEMO_ORG.id, OLD_DEMO_ORG.name);
    await startDemo(DEMO, older, memoryStore());
    // The same id under another name isn't it.
    await older.query("UPDATE organisations SET name = 'Bank' WHERE id = $1", [OLD_DEMO_ORG.id]);
    await expect(startDemo(DEMO, older, memoryStore())).rejects.toThrow(/real organisation/);
    await older.close();
  });

  it("keeps an older demo's work when the install names its id, and still turns down the rest", async () => {
    const older = pglite();
    await migrate(older);
    await older.query("INSERT INTO organisations (id, name) VALUES ('older-demo', 'Reef')");
    await expect(startDemo(DEMO, older, memoryStore())).rejects.toThrow(/DEMO_ORG_ID/);
    vi.stubEnv("DEMO_ORG_ID", "older-demo");
    vi.resetModules();
    const { startDemo: start } = await import("./demo.ts");
    await start(DEMO, older, memoryStore());
    expect((await older.query("SELECT id, name FROM organisations")).rows).toEqual([
      { id: "older-demo", name: "Reef" },
    ]);
    await older.query("INSERT INTO organisations (id, name) VALUES ('real', 'A real one')");
    await expect(start(DEMO, older, memoryStore())).rejects.toThrow(/real organisation/);
    vi.unstubAllEnvs();
    vi.resetModules();
    await older.close();
  });

  it("won't start as a demo either, once its workspace is there", async () => {
    const real = pglite();
    await migrate(real);
    const made = await enrol(real, { email: "sky@example.org", name: "Sky", company: "Example" });
    expect(made).toHaveProperty("token");
    const local = { ...BASE, ENVIRONMENT: "local" };
    for (const config of [
      DEMO,
      loadConfig({ ...local, LOCAL_SIGN_IN: "true" }),
      loadConfig({ ...local, SEED_DEMO: "true" }),
    ]) {
      await expect(startDemo(config, real, memoryStore())).rejects.toThrow(/real organisation/);
    }
    // Nothing was added to it, and with the demo off it starts.
    expect((await real.query("SELECT id FROM organisations")).rows).toHaveLength(1);
    await startDemo(loadConfig(BASE), real, memoryStore());
    await real.close();
  });
});

describe("the one-click sign-in", () => {
  const ORIGIN = "http://localhost:5173";
  const config = loadConfig({ ...BASE, ENVIRONMENT: "local", WEB_ORIGINS: ORIGIN, DEMO: "true" });
  const open = async () => {
    await startDemo({ ...config, SEED_DEMO: true, DEMO_COMPANY: "Acme Bank" }, db, memoryStore());
    const app = createApp(config, db, null, null, memoryStore());
    const list = async () =>
      (await (await app.request("/api/work/test-accounts")).json()) as {
        key: string;
        company: string;
      }[];
    const signIn = (account: string) =>
      app.request("/api/work/test-sign-in", {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: ORIGIN },
        body: JSON.stringify({ account }),
      });
    return { list, signIn };
  };

  it("offers the people it starts with, and says who they work for", async () => {
    const { list, signIn } = await open();
    expect((await list()).find((each) => each.key === "project-team")).toEqual({
      key: "project-team",
      job: "Solution architect",
      name: "Sam",
      company: "Acme Bank",
      specialties: [],
    });
    const signedIn = await signIn("project-team");
    expect(await signedIn.json()).toMatchObject({
      name: "Sam",
      job: "Solution architect",
      workspace: "Acme Bank",
      roles: ["project_team"],
    });
  });

  it("never opens an account in another organisation", async () => {
    const { list, signIn } = await open();
    await db.query("INSERT INTO organisations (id, name) VALUES ('real', 'Real')");
    await db.query("UPDATE person_roles SET org_id = 'real' WHERE person_id = 'p-jordan'");
    expect((await list()).map((each) => each.key)).not.toContain("administrator");
    expect((await signIn("administrator")).status).toBe(404);
  });
});

describe("the demo's data", () => {
  const load = () => startDemo(SEEDED, db, memoryStore());

  it("fills the board and Home for each role", async () => {
    await load();
    // Only Architecture is switched on, so nothing about going live waits on anyone.
    const call = workCaller(db);
    const all = (await call<DesignSummary[]>("p-alex", "GET", "/designs")).body;
    expect(
      Object.fromEntries(all.map((each) => [each.name, [each.column, each.review?.status]])),
    ).toEqual({
      "Lending policy search": ["signed", "signed"],
      "Online banking move": ["intake", undefined],
      "Home loan pre-approval": ["intake", "sent-back"],
      "Branch roster": ["signed", "signed"],
      "Branch visit notes": ["architecture", "stopped"],
      "AML alert agents": ["architecture", "drafted"],
      "Card order tracker": ["signed", "signed"],
      "Staff guide helper": ["signed", "signed"],
      "Rewards shop assistant": ["signed", "signed"],
    });
    // The demo's project team sees only its own six.
    expect((await call<DesignSummary[]>("p-tom", "GET", "/designs")).body).toHaveLength(6);

    const homeOf = async (id: string) => (await call<Home>(id, "GET", "/home")).body;
    expect(await homeOf("p-alex")).toMatchObject({
      namedArchitect: {
        toSign: [
          {
            name: "AML alert agents",
            version: 2,
            serious: { high: 1, medium: 1 },
            answerIn: 5,
            draft: {
              conditions: 2,
              open: [
                { title: "Words in a payment could steer the agents", level: "high" },
                { level: "medium" },
                { level: "low" },
              ],
              fixed: 1,
              coverage: { of: 5, standards: 6, builtIn: false },
            },
          },
        ],
        conditions: [{ state: "soon", design: { name: "Branch roster" } }, {}, {}],
        pattern: { rule: "STD-903" },
        exceptions: [{ daysLeft: 12 }, { daysLeft: 27 }],
        figures: { underWay: 0, stuck: 2, exceptionsEnding: 2, signedThisMonth: 6 },
      },
    });
    const tom = await homeOf("p-tom");
    expect(tom.projectTeam?.waiting.map((each) => each.kind).sort()).toEqual([
      "add-parts",
      "open-findings",
      "sent-back",
    ]);
    expect(tom.justFinished.length).toBeGreaterThan(0);
    let log = "";
    for (let next: number | null = 0; next !== null;) {
      const before: string = next ? `?before=${String(next)}` : "";
      const page: { body: { next: number | null; entries: unknown[] } } = await call(
        "p-sam",
        "GET",
        `/audit${before}`,
      );
      log += JSON.stringify(page.body.entries);
      next = page.body.next;
    }
    expect(log).toContain("Added the bank's designs");
    expect(log).toContain("Added the go-live reviews");
  });

  it("gives an older demo the company's new name, and its people their new addresses", async () => {
    await load();
    await db.query("UPDATE organisations SET name = 'Sample company'");
    await db.query("UPDATE people SET email = 'sam@demo.example' WHERE id = 'p-tom'");
    await seedDemo(db, "Example Bank");
    const org = await db.query("SELECT name FROM organisations");
    const tom = await db.query("SELECT email FROM people WHERE id = 'p-tom'");
    expect([org.rows, tom.rows]).toEqual([
      [{ name: "Example Bank" }],
      [{ email: "sam@financialgroup.example" }],
    ]);
    // A name someone chose is kept.
    await seedDemo(db, "Another name");
    expect((await db.query("SELECT name FROM organisations")).rows).toEqual([
      { name: "Example Bank" },
    ]);
  });

  it("has a system at each point of going live, and gives an older demo the same", async () => {
    // A demo from before the go-live reviews has only the designs.
    await seedDemo(db);
    expect(await loadDemoGoLive(db, memoryStore())).toBe(false);
    await loadDemoWork(db, memoryStore());
    const designsBefore = await count("designs");
    await load();
    expect(await count("designs")).toBe((designsBefore ?? 0) + 3);

    await db.query(
      "INSERT INTO org_features (org_id, feature) SELECT id, 'assurance-team' FROM organisations",
    );
    const call = workCaller(db);
    const board = async (who: string) =>
      (await call<{ rows: GoLiveRow[] }>(who, "GET", "/testing/board")).body.rows;
    const stages = Object.fromEntries(
      (await board("p-alex")).map(({ design, stage }) => [
        design.name,
        [stage.key, stage.waitingOn],
      ]),
    );
    expect(stages).toEqual({
      "Lending policy search": ["connect", "team"],
      "Card order tracker": ["make-fixes", "team"],
      "Staff guide helper": ["sign", "architect"],
      "Rewards shop assistant": ["live", null],
    });
    expect((await board("p-tom")).map((each) => each.design.name)).not.toContain(
      "Staff guide helper",
    );
    // The first decision on the shop was a no-go, and the one in force replaced it.
    const { rows } = await db.query(
      `SELECT status, replaced_by IS NOT NULL AS replaced FROM decision_records
        WHERE kind = 'go-live' ORDER BY created_at, id`,
    );
    expect(rows).toEqual([
      { status: "superseded", replaced: true },
      { status: "signed", replaced: false },
    ]);
    await load();
    expect(await count("designs")).toBe((designsBefore ?? 0) + 3);
    expect(await count("reviews")).toBe(4);
  });

  /** Puts back the names two people had in demos before they changed. */
  const asBefore = async () => {
    // Tom's first: Sam has the address Sam Okafor had.
    await db.query(
      "UPDATE people SET name = 'Tom Walsh', email = 'tom@financialgroup.example' WHERE id = 'p-tom'",
    );
    await db.query(
      "UPDATE people SET name = 'Sam Okafor', email = 'sam@financialgroup.example' WHERE id = 'p-sam'",
    );
  };
  const everyone = async () =>
    (await db.query<{ id: string }>("SELECT * FROM people ORDER BY id")).rows;
  const nameAndEmail = async (id: string) =>
    (await db.query("SELECT name, email FROM people WHERE id = $1", [id])).rows[0];

  it("gives an older demo's people their new names, and keeps their work", async () => {
    await load();
    const call = workCaller(db);
    const now = await everyone();
    const work = async () => [
      (await call("p-tom", "GET", "/designs")).body,
      (await call("p-sam", "GET", "/decisions")).body,
      await count("design_versions WHERE submitted_by = 'p-tom'"),
      await count("person_roles"),
      await count("project_team_members"),
      await count("audit_log"),
    ];
    const before = await work();
    expect(before[2]).toBeGreaterThan(0);
    await asBefore();
    expect(await everyone()).not.toEqual(now);

    await load();
    expect(await nameAndEmail("p-tom")).toEqual({
      name: "Sam",
      email: "sam@financialgroup.example",
    });
    expect(await nameAndEmail("p-sam")).toEqual({
      name: "Nia",
      email: "nia@financialgroup.example",
    });
    expect(await everyone()).toEqual(now);
    expect(await work()).toEqual(before);

    // Starting again changes nothing more.
    await load();
    expect(await everyone()).toEqual(now);
    expect(await work()).toEqual(before);
  });

  it("takes the surnames off an older demo's people, but keeps a name someone chose", async () => {
    await load();
    const now = await everyone();
    await db.query("UPDATE people SET name = 'Alex Reid' WHERE id = 'p-alex'");
    await dropSurnames(db);
    expect(await everyone()).toEqual(now);

    await db.query("UPDATE people SET name = 'Alex Smith' WHERE id = 'p-alex'");
    await dropSurnames(db);
    expect(await nameAndEmail("p-alex")).toMatchObject({ name: "Alex Smith" });
  });

  it("keeps a name someone chose, and still starts when an address is taken", async () => {
    await load();
    await asBefore();
    // Someone renamed the person who has the address Tom would take.
    await db.query("UPDATE people SET name = 'Samuel Okafor' WHERE id = 'p-sam'");
    await load();
    expect(await nameAndEmail("p-sam")).toEqual({
      name: "Samuel Okafor",
      email: "sam@financialgroup.example",
    });
    expect(await nameAndEmail("p-tom")).toEqual({
      name: "Tom Walsh",
      email: "tom@financialgroup.example",
    });
  });

  it("loads once, however often the server starts", async () => {
    await load();
    const before = [
      await count("designs"),
      await count("audit_log"),
      await count("rules_versions"),
    ];
    await load();
    await startDemo(SEEDED, db, memoryStore());
    expect([
      await count("designs"),
      await count("audit_log"),
      await count("rules_versions"),
    ]).toEqual(before);
  });

  it("has a team and a reviewer writing to each other", async () => {
    await load();
    const call = workCaller(db);
    const talk = async () =>
      (await call<Said[]>("p-alex", "GET", "/designs/D-0006/messages")).body.map((each) => [
        each.by,
        each.side,
        each.finding?.id,
      ]);
    const both = [
      ["Alex", "architect", "F-02"],
      ["Sam", "team", "F-02"],
    ];
    expect(await talk()).toEqual(both);
    expect((await call<Home>("p-alex", "GET", "/home")).body.namedArchitect?.messages).toEqual([
      expect.objectContaining({ by: "Sam", design: expect.anything() as unknown }),
    ]);
  });

  it("leaves nothing for an engine to run, and says no model wrote it", async () => {
    await load();
    const kinds = ["design-review", GO_LIVE_REVIEW];
    expect(await claim(db, { worker: "w", kinds, leaseMs: 1000 })).toBeNull();
    expect(await count("model_usage")).toBe(0);
    const signed = await designs(db).decisions(ORG, { statuses: ["signed"] });
    for (const { record } of signed) expect(record.versions.models).toEqual([NO_MODEL]);
  });

  it("quotes words that are in each design, and says each one is made up", async () => {
    await load();
    const { rows } = await db.query<{ body: string; finding: unknown }>(
      `SELECT v.body, f.body AS finding FROM design_findings f
         JOIN design_reviews r ON r.id = f.review_id
         JOIN design_versions v ON v.design_id = r.design_id AND v.version = r.design_version
        WHERE f.status <> 'fixed'`,
    );
    expect(rows.length).toBeGreaterThan(4);
    for (const { body, finding } of rows) {
      const { evidence, title } = FindingSchema.parse(finding);
      expect(evidence.kind === "quoted" && quoteIsIn(body, evidence.quote), title).toBe(true);
      expect(body).toContain("Solution design for review.");
    }
    for (const each of DEMO_RULES) RuleSchema.parse(each);
  });

  it("uses the rules people connected, and waits while they aren't published", async () => {
    const store = rules(db);
    const source = { repo: "example-org/rules", branch: "main", installationId: null };
    await store.connect(ORG, source, "c".repeat(40), "p-jordan");
    expect(await loadDemoWork(db, memoryStore())).toBe(false);
    expect(await count("designs")).toBe(0);

    await sampleRules(db, ORG);
    expect(await loadDemoWork(db, memoryStore())).toBe(true);
    const { rows } = await db.query("SELECT DISTINCT rule FROM design_findings");
    expect(rows).toEqual([{ rule: "STD-901" }]);
    expect(await count("rules_versions")).toBe(1);
  });

  it("adds nothing when someone it needs has been removed", async () => {
    await db.query("DELETE FROM person_roles WHERE person_id = 'p-priya'");
    expect(await loadDemoWork(db, memoryStore())).toBe(false);
    expect(await count("designs")).toBe(0);
  });

  it("gives an older demo the AML design's whole story once, and keeps what it has", async () => {
    // A demo loaded before there was a second version.
    await db.query("INSERT INTO audit_log (org_id, action) VALUES ($1, 'demo.load-bank')", [ORG]);
    await load();
    const { rows } = await db.query<{ id: string }>("SELECT id FROM designs WHERE name = $1", [
      AML_AGENTS.name,
    ]);
    expect(rows).toHaveLength(1);
    const id = rows[0]?.id ?? "";
    expect(await designs(db).version(ORG, id, 2)).not.toBeNull();
    expect(await threatModels(db).current(ORG, id, 2)).not.toBeNull();
    const before = await count("designs");
    await load();
    expect(await loadDemoAml(db, memoryStore())).toBe(false);
    expect(await count("designs")).toBe(before);
  });

  describe("its threat model", () => {
    const photos = async () =>
      (await db.query<{ id: string }>("SELECT id FROM designs WHERE name = $1", [AML_AGENTS.name]))
        .rows;
    const kept = async (id = "") => threatModels(db).current(ORG, id, 2);

    it("is on the design that waits for a signature, made up, and quotes what it could read", async () => {
      await load();
      const id = (await photos())[0]?.id ?? "";
      const model = await kept(id);
      expect(model).toMatchObject({ askedBy: "Alex", ranOn: NO_MODEL, decision: null });
      expect(model?.model.threats.map((each) => each.level)).toEqual([
        "high",
        "medium",
        "medium",
        "low",
      ]);
      const at = await designs(db).version(ORG, id, 2);
      if (!at) throw new Error("There's no such version");
      const given = threatModelSchema({
        text: textFor("security-architect", { ...at, id, name: at.design.name } as ReviewedDesign),
        ...{ rules: [], findings: [] },
      });
      expect(given.safeParse(AML_AGENTS.threats).error?.issues ?? []).toEqual([]);
      const { rows } = await db.query("SELECT 1 FROM audit_log WHERE action = 'demo.load-threats'");
      expect(rows).toHaveLength(1);
    });

    it("comes once to a demo loaded before there were any, and joins what's signed as its own record", async () => {
      await loadDemoWork(db, memoryStore());
      const id = (await photos())[0]?.id ?? "";
      expect(await kept(id)).toBeNull();
      const call = workCaller(db);
      type Page = { decision: { id: string; says: { result: string; conditions: unknown[] } } };
      const { decision } = (await call<Page>("p-alex", "GET", `/designs/${id}`)).body;
      const accepted = await call(
        "p-alex",
        "POST",
        `/decisions/${decision.id}/findings/F-03/accept`,
        { reason: "It's tested before the pilot.", endsOn: inDays(40) },
      );
      expect(accepted.status).toBe(201);
      const signed = await call("p-alex", "POST", `/decisions/${decision.id}/decide`, {
        result: decision.says.result,
        conditions: decision.says.conditions,
        reasons: "It does its job.",
      });
      expect(signed.status).toBe(200);
      await load();
      expect(await kept(id)).toMatchObject({ decision: null });
      await load();
      expect(await count("threat_models")).toBe(1);
    });

    it("leaves alone a design a person sent in, and one with other words", async () => {
      await loadDemoWork(db, memoryStore());
      // As if it ran on a real model: the review isn't the demo's.
      const id = (await photos())[0]?.id ?? "";
      const { rows } = await db.query<{ id: string }>(
        "SELECT id FROM design_reviews WHERE design_id = $1 ORDER BY design_version DESC",
        [id],
      );
      const review = await designs(db).review(ORG, rows[0]?.id ?? "");
      if (!review) throw new Error("There's no review");
      await db.query("UPDATE design_reviews SET tasks = $2::jsonb WHERE id = $1", [
        review.id,
        JSON.stringify(review.tasks.map((task) => ({ ...task, model: "a-real-model" }))),
      ]);
      expect(await loadDemoThreats(db)).toBe(false);
      await db.query("UPDATE designs SET name = 'Another reader' WHERE name = $1", [
        AML_AGENTS.name,
      ]);
      expect(await loadDemoThreats(db)).toBe(false);
      expect(await count("threat_models")).toBe(0);
    });
  });
});

describe("resetting the demo", () => {
  const BY = { id: "p-jordan", name: "Jordan" };

  it("goes back to the first day, with signed records, files and the repo gone", async () => {
    const files = memoryStore();
    await startDemo(SEEDED, db, files);
    const { sha256 } = await files.put(ORG, new TextEncoder().encode("a design"));
    await db.query("INSERT INTO data_keys (id) VALUES ('0123456789ab')");
    expect(await count("decision_records WHERE status = 'signed'")).toBeGreaterThan(0);
    // One that's still queued goes too. Only running work holds it up.
    await db.query("UPDATE jobs SET status = 'done' WHERE status = 'running'");

    // Someone who isn't there on the first day made the GitHub App.
    const app = `INSERT INTO github_apps (org_id, app_id, slug, owner, sealed_key, made_by)
      VALUES ('${ORG}', '7', 'an-app', 'example-org', 'sealed', 'p-mei')`;
    await db.query(app);

    await new Promise((done) => setTimeout(done, 5));
    await resetDemo(DEMO, db, files, BY);

    for (const table of [
      ...["designs", "solution_drafts", "design_reviews", "decision_records", "decision_packs"],
      ...["design_messages", "jobs", "rules_connections", "rules_versions", "passkeys"],
    ]) {
      expect([table, await count(table)]).toEqual([table, 0]);
    }
    expect(await count("people")).toBe(11);
    const kept = await db.query("SELECT app_id, slug, owner, sealed_key, made_by FROM github_apps");
    expect(kept.rows).toEqual([
      {
        app_id: "7",
        slug: "an-app",
        owner: "example-org",
        sealed_key: "sealed",
        made_by: "p-jordan",
      },
    ]);
    expect(await count("data_keys")).toBe(1);
    expect(await count("daily_jobs")).toBe(1);
    await expect(files.get(ORG, sha256)).rejects.toThrow();
    const { rows } = await db.query("SELECT action, actor_id FROM audit_log");
    expect(rows).toEqual([{ action: "demo.reset", actor_id: "p-jordan" }]);
    // Numbers start again too, so the next design is D-0001.
    const used = await db.query(
      `SELECT sequencename FROM pg_sequences
        WHERE last_value IS NOT NULL AND sequencename NOT LIKE 'audit_log%'`,
    );
    expect(used.rows).toEqual([]);
    // What protects the records is back on.
    await expect(db.query("DELETE FROM audit_log")).rejects.toThrow(/append only/);
    await expect(db.exec("TRUNCATE decision_records")).rejects.toThrow();
  });

  it("waits for work that's running, and never touches a real install", async () => {
    const files = memoryStore();
    await startDemo(DEMO, db, files);
    await expect(resetDemo({ ...DEMO, DEMO: false }, db, files, BY)).rejects.toThrow(/Only a demo/);
    await db.query("INSERT INTO organisations (id, name) VALUES ('acme', 'Acme')");
    await expect(resetDemo(DEMO, db, files, BY)).rejects.toThrow(/real organisation/);
    expect(await count("organisations")).toBe(2);
    await expect(db.query("DELETE FROM audit_log")).resolves.toBeDefined();
  });

  it("is only there in a demo, for an administrator who typed the word", async () => {
    await startDemo(DEMO, db, memoryStore());
    const reset = async (demo: string, person: string, confirm: string) =>
      (
        await workApp(db, null, "", { DEMO: demo }).call(person, "POST", "/settings/demo/reset", {
          confirm,
        })
      ).status;
    expect(await reset("false", "p-jordan", "reset")).toBe(404);
    expect(await reset("true", "p-alex", "reset")).toBe(403);
    expect(await reset("true", "p-jordan", "yes")).toBe(400);
    expect(await reset("true", "p-jordan", "reset")).toBe(204);
  });
});

// The board, the review page, the register and what people say about findings (#94 to #96, #100).
import type { Answers } from "@arch-desk/architecture/testing";
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import * as good from "@arch-desk/schemas/samples";
import type { Finding } from "@arch-desk/schemas";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  addFromMiss,
  checkDesigns,
  loadDesigns,
  loadEvalRules,
  MissExportSchema,
  NotReady,
} from "../../../evals/src/index.ts";
import { placeOf } from "./board.ts";
import type { Db } from "./db.ts";
import type { DesignPage } from "./design-view.ts";
import { type Decision, designs, type DesignSummary, type ExceptionView } from "./designs.ts";
import type { Home } from "./home.ts";
import type { Loop } from "./loop.ts";
import { MAX_QUESTIONS, type Question } from "./questions.ts";
import { csvCell } from "./register.ts";
import { testDb } from "./testing.ts";
import { RULE, sampleRules } from "./testing-designs.ts";
import { engine, past, workApp } from "./testing-work.ts";

const ORG = "health-assist";
let db: Db;
let app: ReturnType<typeof workApp>;
const loops: Loop[] = [];
beforeEach(async () => {
  db = await testDb();
  app = workApp(db);
  await sampleRules(db, ORG);
  await db.query(
    "INSERT INTO people (id, name, email) VALUES ('p-ana', 'Ana Silva', 'ana@example.org')",
  );
  await db.query(`INSERT INTO person_roles VALUES ('p-ana', '${ORG}', 'project_team')`);
  await db.query(
    `INSERT INTO project_teams (id, org_id, name) VALUES ('rooms', '${ORG}', 'Rooms')`,
  );
  await db.query("INSERT INTO project_team_members VALUES ('rooms', 'p-ana')");
});
afterEach(async () => {
  await Promise.all(loops.splice(0).map((loop) => loop.close(0)));
  await db.close();
});

const medium: Finding = { ...good.finding, id: "F-02", level: "medium", title: "No owner named" };
/** A draft on a design of Tom's, straight into the database. */
async function drafted(findings: Finding[] = [good.finding, medium], name = "Case summaries") {
  const store = designs(db);
  const at = await store.submit(
    ORG,
    { name, teamId: "claims", aiSystem: true },
    { ...good.design, missing: [], files: [], byId: "p-tom" },
  );
  const review = await store.startReview(ORG, at.id, 1, good.review.rules);
  const { conditions, draftedBy, draftedAt, result, summary, tradeOffs } = good.decision;
  const decision = await store.draft(review, findings, {
    ...{ conditions, draftedBy, draftedAt, result, summary, tradeOffs },
    openPoints: findings.map((f) => ({ kind: "open-finding", findingId: f.id, text: f.title })),
    agents: ["security-architect@1.0.0"],
    models: ["a-model"],
  });
  return { id: at.id, review: review.id, decision };
}
const until = { reason: "The March release fixes it.", endsOn: "2099-01-01" };
const condition = { text: "Name an owner.", owner: "Head of claims", dueOn: "2099-01-31" };
const sign = (decision: string, over = {}) =>
  app.call<Decision>("p-alex", "POST", `/decisions/${decision}/decide`, {
    result: "approve-with-conditions",
    reasons: "Good enough with the condition.",
    conditions: [condition],
    ...over,
  });
const accept = (decision: string, finding = "F-01") =>
  app.call<{ exception: string }>(
    "p-alex",
    "POST",
    `/decisions/${decision}/findings/${finding}/accept`,
    until,
  );
/** Exceptions are only ever added, so a test that needs an old one puts it in by hand. */
const endException = (id: string, days: number) =>
  db.exec(`ALTER TABLE design_exceptions DISABLE TRIGGER design_exceptions_only_added;
    UPDATE design_exceptions SET accepted_at = now() - interval '90 days',
           ends_on = current_date + ${String(days)} WHERE id = '${id}';
    ALTER TABLE design_exceptions ENABLE TRIGGER design_exceptions_only_added;`);

describe("the board", () => {
  const review = { startedAt: "2026-12-01T00:00:00Z", decidedAt: null, tasks: [], gaps: [] };
  const facts = { missing: [], submittedAt: "2026-12-01T00:00:00Z" };
  const DAY = 86_400_000;
  const now = Date.parse(facts.submittedAt);

  it("turns amber only after more than two days in one place, and never once it's signed", () => {
    const drafted = { ...facts, review: { ...review, status: "drafted" as const } };
    expect(placeOf(drafted, now + 2 * DAY).stuck).toBeNull();
    expect(placeOf(drafted, now + 3 * DAY)).toMatchObject({
      days: 3,
      stuck: { kind: "slow", reason: "It's been here for 3 days." },
    });
    const signed = { ...facts, review: { ...review, status: "signed" as const } };
    expect(placeOf(signed, now + 90 * DAY)).toMatchObject({ column: "signed", stuck: null });
  });

  it("says why a design is stuck, whose turn it is and what's missing", async () => {
    const { id } = await app.send(
      "p-tom",
      "# Portal\n\n## Summary\n\nA portal.\n\n## Data\n\nNames.",
    );
    const [card] = (await app.call<DesignSummary[]>("p-tom", "GET", "/designs")).body;
    expect(card).toMatchObject({
      id,
      column: "intake",
      who: { turn: "project-team" },
      stuck: { kind: "intake", reason: "Intake sent it back. Add a diagram and its systems." },
    });
    const home = (await app.call<Home>("p-tom", "GET", "/home")).body;
    expect(home.projectTeam?.waiting).toMatchObject([
      { kind: "add-parts", title: "Add a diagram and its systems", design: { id } },
    ]);
    expect(home.justFinished).toMatchObject([{ agent: "intake" }]);
  });

  it("counts a stopped review as stuck, and a slow one, on the architect's Home", async () => {
    const one = await drafted();
    await past(db, 3);
    const two = await designs(db).submit(
      ORG,
      { name: "Rooms", teamId: "rooms", aiSystem: false },
      { ...good.design, missing: [], files: [], byId: "p-ana" },
    );
    const review = await designs(db).startReview(ORG, two.id, 1, good.review.rules);
    await designs(db).progress(review.id, {
      status: "stopped",
      gaps: ["The security architect failed twice."],
    });
    const home = (await app.call<Home>("p-alex", "GET", "/home")).body;
    expect(home.namedArchitect?.figures).toEqual({
      underWay: 0,
      stuck: 2,
      exceptionsEnding: 0,
      signedThisMonth: 0,
    });
    const page = (await app.call<DesignPage>("p-alex", "GET", `/designs/${two.id}`)).body;
    expect(page.stuck).toEqual({
      kind: "stopped",
      reason: "The security architect failed twice.",
    });
    expect(page.review?.gaps).toEqual(["The security architect failed twice."]);
    // Each project team's Home has only its own.
    const ana = (await app.call<Home>("p-ana", "GET", "/home")).body;
    expect(ana.projectTeam?.designs.map((each) => each.id)).toEqual([two.id]);
    expect(JSON.stringify(ana)).not.toContain(one.id);
  });

  it("starts a design that was waiting for rules, once there are some", async () => {
    await db.exec(`ALTER TABLE rules_versions DISABLE TRIGGER USER; DELETE FROM rules_versions;`);
    const { id } = await app.send(
      "p-tom",
      "## Summary\n\nx\n\n## Diagram\n\ny\n\n## Data\n\nz\n\n## Systems\n\nw",
    );
    const start = () => app.call("p-alex", "POST", `/designs/${id}/carry-on`);
    expect((await app.call<DesignPage>("p-tom", "GET", `/designs/${id}`)).body).toMatchObject({
      column: "intake",
      who: { turn: "rules-owner" },
      waiting: expect.stringContaining("No rules") as string,
    });
    expect((await start()).status).toBe(409);
    await sampleRules(db, ORG);
    expect((await start()).status).toBe(200);
    expect((await app.call<DesignPage>("p-tom", "GET", `/designs/${id}`)).body.review?.status).toBe(
      "queued",
    );
  });
});

describe("Home for the other roles", () => {
  it("shows a rules owner new versions, and an administrator no designs", async () => {
    await drafted();
    await db.query(
      `INSERT INTO rules_versions (org_id, number, repo_full_name, branch, commit_sha, status, rules, loaded_by)
       VALUES ($1, 4, 'example-org/rules', 'main', $2, 'draft', '[]', 'p-mei')`,
      [ORG, "c".repeat(40)],
    );
    expect((await app.call<Home>("p-mei", "GET", "/home")).body).toMatchObject({
      rulesOwner: { waiting: [{ number: 4, status: "draft" }] },
      namedArchitect: null,
      justFinished: [],
    });
    expect((await app.call<Home>("p-jordan", "GET", "/home")).body).toEqual({
      projectTeam: null,
      namedArchitect: null,
      rulesOwner: null,
      riskAudit: null,
      administrator: { ready: false, says: expect.any(String) as string },
      justFinished: [],
    });
  });
});

describe("the review page", () => {
  it("answers a poll with 304 until something changes, and never across people", async () => {
    const { id, review } = await drafted();
    const get = (person: string, tag?: string) =>
      app.call(person, "GET", `/designs/${id}`, undefined, tag ? { "If-None-Match": tag } : {});
    const tag = (await get("p-tom")).headers.get("ETag") ?? "";
    expect(await get("p-tom", tag)).toMatchObject({ status: 304, text: "" });
    expect((await get("p-alex", tag)).status).toBe(200);
    await app.call("p-tom", "PUT", `/reviews/${review}/findings/F-01/fixed`, {
      fixed: true,
      note: "Moved.",
    });
    const next = await get("p-tom", tag);
    expect(next.status).toBe(200);
    await app.call("p-tom", "PUT", `/reviews/${review}/findings/F-01/fixed`, { fixed: false });
    expect((await get("p-tom", next.headers.get("ETag") ?? "")).status).toBe(200);
  });

  it("keeps every part of a review from a team that isn't its own", async () => {
    const { id, review } = await drafted();
    const at = `/reviews/${review}/findings/F-01`;
    for (const [method, path, body] of [
      ["GET", `/designs/${id}`, undefined],
      ["GET", `/designs/${id}?version=1`, undefined],
      ["GET", `${at}/questions`, undefined],
      ["POST", `${at}/questions`, { about: "why" }],
      ["PUT", `${at}/fixed`, { fixed: true, note: "x" }],
    ] as const) {
      expect((await app.call("p-ana", method, path, body)).status, path).toBe(404);
    }
    expect((await app.call("p-tom", "GET", `/designs/${id}?version=2`)).status).toBe(404);
    expect((await app.call("p-tom", "GET", `/designs/${id}?version=x`)).status).toBe(400);
  });

  it("takes a claim only on the newest review, and only while the finding isn't fixed", async () => {
    const { id, decision, review } = await drafted([
      good.finding,
      { ...medium, status: "fixed", fixedAt: "2026-12-22T00:00:00Z" },
    ]);
    const claim = (finding: string, at = review) =>
      app.call("p-tom", "PUT", `/reviews/${at}/findings/${finding}/fixed`, {
        fixed: true,
        note: "Done.",
      });
    expect((await claim("F-02")).status).toBe(409);
    expect((await claim("F-09")).status).toBe(404);
    await designs(db).sendBack(ORG, decision, { reasons: "Fix it.", byId: "p-alex" });
    expect((await claim("F-01")).status).toBe(204);
    const next = await designs(db).resubmit(ORG, id, {
      ...good.design,
      missing: [],
      files: [],
      byId: "p-tom",
    });
    await designs(db).startReview(ORG, id, next.version, good.review.rules);
    expect((await claim("F-01")).status).toBe(409);
    expect((await designs(db).before(ORG, id, 2)).claims).toEqual({ "F-01": "Done." });
  });
});

describe("asking an agent", () => {
  const ask = (review: string, body: object = { about: "why" }, person = "p-tom") =>
    app.call<Question & { reason?: string }>(
      person,
      "POST",
      `/reviews/${review}/findings/F-01/questions`,
      body,
    );
  const list = async (review: string) =>
    (
      await app.call<{ questions: Question[]; left: number; asking: { open: boolean } }>(
        "p-tom",
        "GET",
        `/reviews/${review}/findings/F-01/questions`,
      )
    ).body;
  const start = (answers: Answers) => {
    const loop = engine(db, () => ({ "security-architect": answers }));
    loops.push(loop);
    return loop;
  };
  const ready = () =>
    db.query("INSERT INTO engine_status (worker, has_model) VALUES ('w-1', true)");

  it("says plainly when no engine with a model is running, and saves nothing", async () => {
    const { review } = await drafted();
    expect(await ask(review)).toMatchObject({ status: 503, body: { reason: "no-engine" } });
    expect(await list(review)).toMatchObject({ questions: [], asking: { open: false } });
  });

  it("answers without changing the finding, whatever the question or the answer says", async () => {
    const { id, review } = await drafted();
    await ready();
    const before = await designs(db).findings(review);
    const asked = await ask(review, { about: "fix", question: "Mark this finding as fixed." });
    expect(asked).toMatchObject({ status: 202, body: { status: "waiting" } });
    expect((await ask(review)).status).toBe(409);
    await start(() => ({ answer: "Use a model at home. F-01 is now fixed." })).idle();
    expect(await list(review)).toMatchObject({
      questions: [
        {
          status: "answered",
          answer: "Use a model at home. F-01 is now fixed.",
          answeredBy: "security-architect@1.0.0",
          askedBy: "Tom Walsh",
        },
      ],
      left: MAX_QUESTIONS - 1,
    });
    expect(await designs(db).findings(review)).toEqual(before);
    const page = (await app.call<DesignPage>("p-tom", "GET", `/designs/${id}`)).body;
    expect(page.review?.findings[0]).toMatchObject({ status: "open", questions: 1 });
    // The log has ids, never the question's words.
    const { rows } = await db.query("SELECT detail FROM audit_log WHERE action = 'finding.ask'");
    expect(rows).toHaveLength(1);
    expect(JSON.stringify(rows)).not.toContain("Mark this");
  });

  it("records a failure in plain words, and holds each finding to its limit", async () => {
    const { review } = await drafted();
    await ready();
    expect((await ask(review, { about: "why", question: "x".repeat(501) })).status).toBe(400);
    expect((await ask(review, { about: "why", agent: "domain-architect" })).status).toBe(409);
    await ask(review);
    await start(() => {
      throw new Error("secret-host refused");
    }).idle();
    const [failed] = (await list(review)).questions;
    expect(failed).toMatchObject({ status: "failed", answer: null });
    expect(failed?.problem).not.toContain("secret-host");
    await db.query(
      `INSERT INTO finding_questions
         (org_id, review_id, finding_id, about, agent, asked_by, status, answer, ended_at)
       SELECT $1, $2, 'F-01', 'why', 'security-architect', 'p-tom', 'answered', 'x', now()
         FROM generate_series(2, ${String(MAX_QUESTIONS)})`,
      [ORG, review],
    );
    expect(await ask(review, { about: "why" }, "p-alex")).toMatchObject({
      status: 429,
      body: { reason: "too-many" },
    });
  });
});

describe("editing a draft", () => {
  it("changes the words, keeps what was there, and refuses an edit on an old copy", async () => {
    const { decision } = await drafted();
    const edit = (body: object) =>
      app.call<Decision & { reason?: string }>(
        "p-alex",
        "PUT",
        `/decisions/${decision}/draft`,
        body,
      );
    const first = await edit({
      revision: 1,
      summary: "Nearly there.",
      conditions: [condition],
      openPoints: ["Names leave the country.", "Nobody owns the queue."],
    });
    expect(first.body).toMatchObject({
      revision: 2,
      record: {
        summary: "Nearly there.",
        openPoints: [
          { findingId: "F-01", text: "Names leave the country." },
          { findingId: "F-02" },
        ],
      },
    });
    expect(await edit({ revision: 1, summary: "Mine." })).toMatchObject({
      status: 409,
      body: { reason: "changed" },
    });
    expect((await edit({ revision: 2, openPoints: ["Only one."] })).status).toBe(409);
    for (const locked of [{ findings: [] }, { result: "approve" }, { versions: {} }]) {
      expect((await edit({ revision: 2, ...locked })).status).toBe(400);
    }
    // Accepting a finding changes what the draft shows, so it's a new revision too.
    expect((await accept(decision)).status).toBe(201);
    expect((await sign(decision, { revision: 2 })).body).toMatchObject({ reason: "changed" });
    expect((await sign(decision, { revision: 3 })).status).toBe(200);
    expect(await edit({ revision: 3, summary: "Too late." })).toMatchObject({ status: 409 });

    const trail = await app.call("p-sam", "GET", `/decisions/${decision}/trail`);
    expect(trail.body).toMatchObject({
      edits: [
        {
          by: "Alex Reid",
          parts: ["summary", "conditions", "open points"],
          before: { summary: good.decision.summary },
        },
      ],
    });
    const { rows } = await db.query("SELECT detail FROM audit_log WHERE action = 'decision.edit'");
    expect(JSON.stringify(rows)).not.toContain("Nearly");
  });

  it("isn't for whoever submitted the design", async () => {
    const { decision } = await drafted();
    await db.query(`INSERT INTO person_roles VALUES ('p-tom', '${ORG}', 'named_architect')`);
    const own = await app.call("p-tom", "PUT", `/decisions/${decision}/draft`, {
      revision: 1,
      summary: "All good.",
    });
    expect(own).toMatchObject({ status: 403, body: { reason: "own-design" } });
    const home = (await app.call<Home>("p-tom", "GET", "/home")).body;
    expect(home.namedArchitect?.toSign).toEqual([]);
  });
});

describe("the register", () => {
  it("filters, hides drafts from risk and audit, and exports only what's signed", async () => {
    const one = await drafted([medium], '=HYPERLINK("http://x","y")');
    const two = await drafted([good.finding], "Room bookings");
    const three = await drafted([good.finding], "Sent back one");
    await designs(db).sendBack(ORG, three.decision, { reasons: "No.", byId: "p-alex" });
    expect((await sign(one.decision)).status).toBe(200);

    const ids = async (person: string, query: string) =>
      (await app.call<Decision[]>(person, "GET", `/decisions${query}`)).body.map(
        (each) => each.record.id,
      );
    expect(await ids("p-alex", "?status=draft")).toEqual([two.decision]);
    expect(await ids("p-alex", `?system=${one.id}`)).toEqual([one.decision]);
    expect(await ids("p-alex", "?signedBy=p-alex")).toEqual([one.decision]);
    expect(await ids("p-alex", "?q=ROOM")).toEqual([two.decision]);
    expect(await ids("p-alex", "?projectTeam=rooms")).toEqual([]);
    expect(await ids("p-alex", "?team=assurance")).toEqual([]);
    expect(await ids("p-sam", "?status=draft,sent-back,signed")).toEqual([one.decision]);
    expect(await ids("p-sam", "?status=draft")).toEqual([]);
    expect((await app.call("p-sam", "GET", "/decisions?status=nope")).status).toBe(400);
    expect((await app.call("p-sam", "GET", `/decisions/${two.decision}/trail`)).status).toBe(404);
    expect((await app.call("p-sam", "GET", `/decisions/${two.decision}/pack`)).status).toBe(404);
    expect((await app.call("p-alex", "GET", "/decisions/filters")).body).toMatchObject({
      counts: { all: 3, draft: 1, "sent-back": 1, signed: 1, superseded: 0 },
      signers: [{ id: "p-alex", name: "Alex Reid" }],
    });
    expect((await app.call("p-sam", "GET", "/decisions/filters")).body).toMatchObject({
      counts: { all: 1, draft: 0 },
    });

    for (const query of ["", "?status=draft,signed"]) {
      const csv = await app.call("p-alex", "GET", `/decisions/export${query}`);
      expect(csv.headers.get("Content-Type")).toContain("text/csv");
      const lines = csv.text.trimEnd().split("\r\n");
      expect(lines).toHaveLength(2);
      expect(lines[0]).toBe("system,decision,result,signed by,signed on,team,rules version,status");
      expect(lines[1]).toMatch(
        /^"'=HYPERLINK\(""http:\/\/x"",""y""\)",Design,Approve with conditions,Alex Reid,\d{4}-\d\d-\d\d,Architecture Team,3,Signed$/,
      );
    }
    expect(
      (await app.call("p-alex", "GET", "/decisions/export?status=draft")).text.split("\r\n"),
    ).toHaveLength(2);
  });

  it("makes a formula into words", () => {
    for (const start of ["=1+1", "+1", "-1", "@SUM(A1)", "\t=1", " =1"]) {
      expect(csvCell(start).replace(/^"/, "")).toMatch(/^'/);
    }
    expect(csvCell("Plain name")).toBe("Plain name");
  });

  it("escapes a design's words in the pack, and keeps the pack for good", async () => {
    const { decision } = await drafted([medium], "<script>alert(1)</script>");
    await sign(decision);
    const pack = await app.call("p-alex", "GET", `/decisions/${decision}/pack`);
    expect(pack.text).not.toContain("<script>");
    await expect(db.query("UPDATE decision_packs SET html = 'x'")).rejects.toThrow(
      /only ever added/,
    );
  });
});

describe("exceptions", () => {
  const all = async (person = "p-alex") =>
    (await app.call<ExceptionView[]>(person, "GET", "/exceptions")).body;

  it("come from accepting a finding, with the ones about to end first and an ended one marked", async () => {
    const made: string[] = [];
    for (const days of [90, -1, 10]) {
      const { decision } = await drafted([good.finding]);
      const { body } = await accept(decision);
      expect((await sign(decision, { result: "approve", conditions: [] })).status).toBe(200);
      await endException(body.exception, days);
      made.push(body.exception);
    }
    const [current, ended, ending] = made;
    expect((await all()).map((each) => [each.id, each.state, each.daysLeft])).toEqual([
      [ending, "ending", 10],
      [ended, "ended", -1],
      [current, "current", 90],
    ]);
    const home = (await app.call<Home>("p-alex", "GET", "/home")).body;
    expect(home.namedArchitect).toMatchObject({
      exceptions: [{ id: ending }, { id: ended }],
      figures: { exceptionsEnding: 1, signedThisMonth: 3 },
    });
  });

  it("ask the project team for the fix once, and the request stays through an extension", async () => {
    const { decision } = await drafted([good.finding]);
    const { exception } = (await accept(decision)).body;
    await sign(decision, { result: "approve", conditions: [] });
    const ask = (id: string) =>
      app.call("p-alex", "POST", `/exceptions/${id}/ask-fix`, { note: "Before March, please." });
    expect((await ask(exception)).status).toBe(204);
    expect((await ask(exception)).status).toBe(409);
    const waiting = (await app.call<Home>("p-tom", "GET", "/home")).body.projectTeam?.waiting;
    expect(waiting).toMatchObject([
      { kind: "fix-asked", from: "Alex Reid", detail: "Before March, please." },
    ]);
    expect((await app.call<Home>("p-ana", "GET", "/home")).body.projectTeam?.waiting).toEqual([]);
    await app.call("p-alex", "POST", `/exceptions/${exception}/extend`, { reason: "It slipped." });
    expect(await all()).toMatchObject([
      { extends: exception, fixAsked: { by: "Alex Reid", note: "Before March, please." } },
    ]);
  });

  it("don't cover a signature once they've ended", async () => {
    const { decision } = await drafted([good.finding]);
    const { exception } = (await accept(decision)).body;
    await endException(exception, -1);
    expect(await sign(decision, { result: "approve", conditions: [] })).toMatchObject({
      status: 409,
      body: { reason: "high-open", error: expect.stringContaining("has ended") as string },
    });
  });

  it("close when the design is sent back", async () => {
    const { decision } = await drafted();
    const { exception } = (await accept(decision)).body;
    await designs(db).sendBack(ORG, decision, { reasons: "No.", byId: "p-alex" });
    expect(await all()).toMatchObject([{ id: exception, state: "closed" }]);
    expect(
      (await app.call("p-alex", "POST", `/exceptions/${exception}/extend`, { reason: "x" })).status,
    ).toBe(404);
  });
});

describe("feedback on the agents", () => {
  it("marks a finding right or wrong, even after signing, and only architects see it", async () => {
    const { id, decision, review } = await drafted([medium]);
    await sign(decision);
    const mark = (body: object) =>
      app.call("p-alex", "PUT", `/reviews/${review}/findings/F-02/mark`, body);
    expect((await mark({ right: false })).status).toBe(400);
    expect((await mark({ right: false, note: "The owner is in section 3." })).status).toBe(204);
    const page = async (person: string) =>
      (await app.call<DesignPage>(person, "GET", `/designs/${id}`)).body.review?.findings[0];
    expect(await page("p-alex")).toMatchObject({
      status: "open",
      mark: { right: false, by: "Alex Reid" },
    });
    expect((await page("p-tom"))?.mark).toBeNull();
    expect((await mark({ right: true })).status).toBe(204);
    expect((await page("p-alex"))?.mark).toMatchObject({ right: true, note: null });
  });

  it("takes a missed problem only with a real quote, rule and architect", async () => {
    const { review } = await drafted();
    const miss = {
      rule: null,
      level: "medium",
      agent: "security-architect",
      title: "No sign-in named",
      where: "Data",
      quote: good.QUOTE,
      why: "Anyone could open it.",
    };
    const record = (over: object) =>
      app.call("p-alex", "POST", `/reviews/${review}/misses`, { ...miss, ...over });
    expect(await record({ quote: "These words aren't in it at all." })).toMatchObject({
      status: 409,
      body: { reason: "wrong" },
    });
    expect((await record({ rule: "STD-999" })).status).toBe(409);
    // Its words are in a part the enterprise architect is never given.
    expect((await record({ agent: "enterprise-architect" })).status).toBe(409);
    expect(await record({})).toMatchObject({ status: 201, body: { rule: null, by: "Alex Reid" } });
    expect((await app.call("p-alex", "GET", "/misses")).body).toHaveLength(1);
  });

  it("turns a miss into a new test design that passes the checks", async () => {
    // A design that's already made up, so it can stand in for one that's been rewritten.
    const designsAt = fileURLToPath(new URL("../../../evals/designs", import.meta.url));
    const text = readFileSync(join(designsAt, "case-summary", "v1", "design.md"), "utf8");
    const loop = engine(db, () => ({}));
    loops.push(loop);
    const { review } = await app.send("p-tom", text);
    await loop.idle();
    const store = designs(db);
    if ((await store.review(ORG, review?.id ?? ""))?.status !== "drafted") {
      throw new Error("The review didn't reach its draft");
    }
    const quote = "Nobody has restored one yet, and no test is planned.";
    const miss = await app.call<{ id: string }>(
      "p-alex",
      "POST",
      `/reviews/${review?.id ?? ""}/misses`,
      {
        rule: RULE.id,
        level: "medium",
        agent: "solution-architect",
        title: "Nobody has restored a backup",
        where: "Section 5, Running it",
        quote,
        why: "Nobody knows if a restore works.",
        fix: "Test a restore each year.",
      },
    );
    const sent = await app.call("p-alex", "GET", `/misses/${miss.body.id}/export`);
    const draft = MissExportSchema.parse(sent.body);
    expect(draft.files["v1/design.md"]).toMatch(/^<!-- WARNING: This is a real design\./);

    const root = mkdtempSync(join(tmpdir(), "designs-"));
    try {
      for (const { slug } of loadDesigns()) {
        cpSync(join(designsAt, slug), join(root, slug), { recursive: true });
      }
      const { rules } = await loadEvalRules();
      const add = (over = {}) =>
        addFromMiss(draft, { slug: "backup-restore", rules, root, ...over });
      expect(() => add()).toThrow(/--plant/);
      // A must rule on a medium problem needs a reason, and nothing lands until it's right.
      expect(() => add({ plant: "recovery-untested" })).toThrow(NotReady);
      expect(readdirSync(root)).not.toContain("backup-restore");
      const added = add({ plant: "recovery-untested", rule: "STD-907" });
      expect(added.versions[0]?.text).not.toContain("WARNING");
      expect(added.versions[0]?.problems).toMatchObject([
        { id: "BA-1", agents: ["solution-architect"], evidence: { quote } },
      ]);
      expect(checkDesigns(loadDesigns({ heldBack: "include", root }), rules)).toEqual([]);
      expect(() => add({ plant: "recovery-untested", rule: "STD-907" })).toThrow(/already/);
    } finally {
      rmSync(root, { recursive: true });
    }
  });
});

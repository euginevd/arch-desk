// What an architect and a project team write to each other: who can, what it never touches, and
// what each person has read.
import * as good from "@arch-desk/schemas/samples";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Said } from "./conversation.ts";
import type { Db } from "./db.ts";
import type { DesignPage } from "./design-view.ts";
import { designs } from "./designs.ts";
import type { Home } from "./home.ts";
import { LIMITS } from "./limits.ts";
import type { Message } from "./messages.ts";
import { testDb } from "./testing.ts";
import { sampleRules } from "./testing-designs.ts";
import { engine, workApp } from "./testing-work.ts";

const ORG = "health-assist";
let db: Db;
let app: ReturnType<typeof workApp>;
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
afterEach(() => db.close());

/** A draft on a design of Sam's. */
async function drafted(name = "Case summaries") {
  const store = designs(db);
  const at = await store.submit(
    ORG,
    { name, teamId: "claims", aiSystem: true },
    { ...good.design, missing: [], files: [], byId: "p-tom" },
  );
  const review = await store.startReview(ORG, at.id, 1, good.review.rules);
  const { draftedBy, draftedAt } = good.decision;
  const decision = await store.draft(review, [{ ...good.finding, level: "medium" }], {
    ...{ draftedBy, draftedAt, conditions: [], summary: "It works.", tradeOffs: [] },
    ...{ result: "approve", openPoints: [], agents: ["security-architect@1.0.0"], models: ["m"] },
  });
  await db.query("DELETE FROM jobs WHERE ref = $1", [review.id]);
  return { id: at.id, review: review.id, decision };
}
const say = (person: string, id: string, words: string, about?: object) =>
  app.call<Said>(person, "POST", `/designs/${id}/messages`, { words, ...(about && { about }) });
const talk = async (person: string, id: string) =>
  (await app.call<Said[]>(person, "GET", `/designs/${id}/messages`)).body;
const open = (person: string, id: string, upTo: string) =>
  app.call(person, "POST", `/designs/${id}/messages/read`, { upTo });
const unread = async (person: string) =>
  (await app.call<{ unread: number }>(person, "GET", "/messages/unread")).body.unread;
const waiting = async (person: string) =>
  (await app.call<Home>(person, "GET", "/home")).body.namedArchitect?.messages.map(
    (each) => each.words,
  );

describe("writing on a design", () => {
  it("goes both ways, oldest first, and says who's on which side", async () => {
    const { id, review } = await drafted();
    const about = { review, finding: "F-01" };
    const asked = await say("p-alex", id, "  Who owns it?  ", about);
    expect(asked.status).toBe(201);
    await say("p-tom", id, "The Head of data.");
    expect(await talk("p-tom", id)).toMatchObject([
      {
        ...{ by: "Alex Reid", side: "architect", mine: false, unread: true, words: "Who owns it?" },
        finding: { id: "F-01", title: good.finding.title, version: 1 },
      },
      { by: "Sam Rivera", side: "team", mine: true, unread: false, finding: null },
    ]);
    const page = await app.call<DesignPage>("p-alex", "GET", `/designs/${id}`);
    expect(page.body.messages).toBe(2);
    expect(page.text).not.toContain("Who owns it?");
  });

  it("is for the design's own team and the architects, and nobody else", async () => {
    const { id } = await drafted();
    const first = (await say("p-alex", id, "Who owns it?")).body.id;
    for (const design of [id, "D-9999"]) {
      for (const [method, path, body] of [
        ["GET", "messages", undefined],
        ["POST", "messages", { words: "Hello" }],
        ["POST", "messages/read", { upTo: first }],
      ] as const) {
        const at = `/designs/${design}/${path}`;
        expect(await app.call("p-ana", method, at, body), at).toMatchObject({
          status: 404,
          body: { error: "No such design." },
        });
        for (const other of ["p-mei", "p-sam", "p-jordan"]) {
          expect((await app.call(other, method, at, body)).status, `${other} ${at}`).toBe(403);
        }
      }
    }
    expect(await talk("p-alex", id)).toHaveLength(1);
  });

  it("writes for the team when an architect is on it", async () => {
    const { id } = await drafted();
    // Casey has every role, and is on the design's team.
    expect((await say("p-casey", id, "From our side.")).body.side).toBe("team");
    expect(await waiting("p-casey")).toEqual([]);
    expect(await waiting("p-alex")).toEqual(["From our side."]);
  });

  it("refuses nothing, too much, and a finding from another design", async () => {
    const [{ id }, other] = [await drafted(), await drafted("Another")];
    expect((await say("p-tom", id, "   ")).status).toBe(400);
    expect((await say("p-tom", id, "x".repeat(2001))).status).toBe(400);
    expect((await say("p-tom", id, "x".repeat(2000))).status).toBe(201);
    for (const about of [
      { review: other.review, finding: "F-01" },
      { review: other.review, finding: "F-99" },
    ]) {
      expect(await say("p-tom", id, "About this", about)).toMatchObject({
        status: 404,
        body: { error: "No such finding." },
      });
    }
  });

  it("has a limit for each person", async () => {
    const { id } = await drafted();
    await db.query("INSERT INTO limit_counts (name, who, count) VALUES ('messages', 'p-tom', $1)", [
      LIMITS.messages.each,
    ]);
    const no = await say("p-tom", id, "One more");
    expect(no).toMatchObject({ status: 429, body: { reason: "limit" } });
    expect(no.headers.get("Retry-After")).toBeTruthy();
    expect((await say("p-alex", id, "Mine still works")).status).toBe(201);
  });

  it("is in the audit log by its id, without the words, and never changes", async () => {
    const { id, review } = await drafted();
    const about = { review, finding: "F-01" };
    const { body } = await say("p-tom", id, "The heron ledger.", about);
    const { rows } = await db.query(
      "SELECT actor_id, detail FROM audit_log WHERE action = 'design.message'",
    );
    expect(rows).toEqual([
      { actor_id: "p-tom", detail: { design: id, message: body.id, ...about } },
    ]);
    const log = await app.call("p-sam", "GET", "/audit");
    expect(log.text).toContain(`Wrote a message on design ${id} about finding F-01`);
    expect(log.text).not.toContain("heron");
    for (const change of ["UPDATE design_messages SET words = 'x'", "DELETE FROM design_messages"])
      await expect(db.query(change)).rejects.toThrow(/only ever added/);
    for (const method of ["PUT", "DELETE"]) {
      const gone = await app.call("p-tom", method, `/designs/${id}/messages/${body.id}`, {});
      expect(gone.status).toBe(404);
    }
  });
});

describe("what a message never touches", () => {
  it("is the decision: not before it's signed, not after, and not its evidence pack", async () => {
    const { id, decision } = await drafted();
    const before = await designs(db).decision(ORG, decision);
    await say("p-tom", id, "The heron ledger, before.");
    expect(await designs(db).decision(ORG, decision)).toEqual(before);

    await designs(db).acceptFinding(ORG, decision, "F-01", {
      ...{ reason: "Soon.", endsOn: "2099-01-01", byId: "p-alex" },
    });
    await designs(db).sign(ORG, decision, {
      ...{ result: "approve", conditions: [], reasons: "Fine." },
      ...{ byId: "p-alex", byName: "Alex Reid" },
    });
    const [signed, pack] = [
      await designs(db).decision(ORG, decision),
      await designs(db).pack(ORG, decision),
    ];
    // The pack's audit trail says there was one, by its id.
    expect(pack?.html).toContain("Wrote a message");
    expect(pack?.html).not.toContain("heron");

    expect((await say("p-tom", id, "The heron ledger, after.")).status).toBe(201);
    expect(await designs(db).decision(ORG, decision)).toEqual(signed);
    expect(await designs(db).pack(ORG, decision)).toEqual(pack);
    expect((await app.call<DesignPage>("p-alex", "GET", `/designs/${id}`)).body).toMatchObject({
      review: { status: "signed" },
      messages: 2,
    });
  });

  it("is an agent: none is ever given one, and nor is the assistant", async () => {
    const { id, decision } = await drafted();
    await say("p-tom", id, "The heron ledger.");
    await designs(db).sendBack(ORG, decision, { reasons: "Not yet.", byId: "p-alex" });
    await say("p-alex", id, "The heron ledger again.");
    const parts = ["Summary", "Diagram", "Data", "Systems"].map((each) => `## ${each}\n\nThe app.`);
    const sent = await app.send("p-tom", parts.join("\n\n"), { to: id });
    expect(sent.review).not.toBeNull();

    const given: string[] = [];
    const note = (each: { system: string; prompt: string }) =>
      given.push(each.system, each.prompt) && undefined;
    const nothing = { checked: "Every rule.", findings: [], tradeOffs: [] };
    const answers = (each: { system: string; prompt: string }) => {
      note(each);
      return nothing;
    };
    const loop = engine(
      db,
      () =>
        Object.fromEntries(
          ["enterprise", "domain", "solution", "security"].map((each) => [
            `${each}-architect`,
            answers,
          ]),
        ),
      undefined,
      (each, results, call) => {
        note(each);
        given.push(JSON.stringify(results));
        return call === 1
          ? [
              { tool: "open_design", input: { design: id } },
              { tool: "whats_waiting", input: {} },
            ]
          : [];
      },
    );
    await db.query("INSERT INTO engine_status (worker, has_model) VALUES ('w-1', true)");
    await app.call("p-alex", "POST", "/desk/questions", { question: "What did Sam write?" });
    await loop.idle();
    await loop.close();
    expect(given.length).toBeGreaterThan(8);
    expect(given.join("\n")).toContain("Case summaries");
    expect(given.join("\n")).not.toContain("heron");
  });
});

describe("what's been read", () => {
  it("shows an architect a team that's waiting, until someone answers or they open it", async () => {
    const [{ id }, other] = [await drafted(), await drafted("Another")];
    await say("p-tom", id, "Is that enough?");
    await say("p-tom", other.id, "And this one?");
    const last = (await say("p-tom", id, "By Friday, if you can.")).body.id;
    // One row a design, with the newest words, and the team that's waited longest first.
    expect(await waiting("p-alex")).toEqual(["And this one?", "By Friday, if you can."]);
    expect((await app.call<Home>("p-tom", "GET", "/home")).body.namedArchitect).toBeNull();

    await open("p-alex", id, last);
    expect(await waiting("p-alex")).toEqual(["And this one?"]);
    // Priya hasn't opened it. An answer from anyone takes it off hers too.
    expect(await waiting("p-priya")).toHaveLength(2);
    await say("p-alex", id, "Yes.");
    expect(await waiting("p-priya")).toEqual(["And this one?"]);
    await say("p-tom", id, "Thanks. One more thing.");
    expect(await waiting("p-alex")).toEqual(["And this one?", "Thanks. One more thing."]);
  });

  it("only marks what was there when they looked", async () => {
    const { id } = await drafted();
    const seen = (await say("p-tom", id, "One")).body.id;
    await say("p-tom", id, "Two");
    await open("p-alex", id, seen);
    expect((await talk("p-alex", id)).map((each) => each.unread)).toEqual([false, true]);
    expect(await waiting("p-alex")).toEqual(["Two"]);
  });

  it("counts a requester's inbox, and is the same wherever they read it", async () => {
    const { id, review } = await drafted();
    const list = async () => (await app.call<Message[]>("p-tom", "GET", "/messages")).body;
    expect(await unread("p-tom")).toBe(0);
    const about = { review, finding: "F-01" };
    const first = (await say("p-alex", id, "Who owns it?", about)).body.id;
    await say("p-tom", id, "The Head of data.");
    await say("p-priya", id, "Thanks.");
    expect(await list()).toMatchObject([
      { kind: "message", from: { name: "Priya Natarajan" }, title: "Wrote to you", unread: true },
      {
        ...{ id: `message ${first}`, title: "Wrote to you about F-01", words: "Who owns it?" },
        ...{ finding: "F-01", version: null, unread: true },
      },
    ]);
    expect(await unread("p-tom")).toBe(2);

    // Read on the design's page, then in the inbox.
    await open("p-tom", id, first);
    expect(await unread("p-tom")).toBe(1);
    const ids = (await list()).map((each) => each.id);
    await app.call("p-tom", "POST", "/messages/read", { ids: [...ids, "made up"] });
    expect(await unread("p-tom")).toBe(0);
    const { rows } = await db.query("SELECT message FROM message_reads WHERE person_id = 'p-tom'");
    expect(rows).toHaveLength(2);
    // Someone else on the team hasn't read them.
    expect(await unread("p-casey")).toBe(2);
    expect(await unread("p-ana")).toBe(0);
  });
});

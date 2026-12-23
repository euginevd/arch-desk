// Comments on exact words in a design: who can, where they go in a later version, what they never
// touch, and what's stored.
import * as good from "@arch-desk/schemas/samples";
import { beforeEach, afterEach, describe, expect, it } from "vitest";
import type { Comment } from "./comments.ts";
import type { Db } from "./db.ts";
import type { DesignPage } from "./design-view.ts";
import { designs } from "./designs.ts";
import { memoryStore } from "./files.ts";
import type { Home } from "./home.ts";
import type { Unread } from "./messages.ts";
import { runDaily } from "./retention.ts";
import { pglite, testPg } from "./testing.ts";
import { sampleRules } from "./testing-designs.ts";
import { workApp } from "./testing-work.ts";

const ORG = "health-assist";
const QUOTE = "The zebra ledger is kept in Sydney.";
const V1 = `${good.design.text}\n\n## Storage\n\nFirst line. **The zebra ledger** is kept in Sydney. Last line.\n`;
let pg: Awaited<ReturnType<typeof testPg>>;
let db: Db;
let app: ReturnType<typeof workApp>;
beforeEach(async () => {
  pg = await testPg();
  db = pglite(pg);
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

const sent = (text: string) => ({ ...good.design, text, missing: [], files: [], byId: "p-tom" });
const submit = async (name = "Case summaries") =>
  (await designs(db).submit(ORG, { name, teamId: "claims", aiSystem: true }, sent(V1))).id;
const storage = async (id: string) => {
  const { body } = await app.call<DesignPage>("p-alex", "GET", `/designs/${id}`);
  return body.sections.find((each) => each.heading === "Storage")?.id ?? "";
};
const comment = async (person: string, id: string, over: object = {}) =>
  app.call<{ id: string; error?: string }>(person, "POST", `/designs/${id}/comments`, {
    ...{ version: 1, section: await storage(id), quote: QUOTE, words: "Which region?" },
    ...over,
  });
const list = async (person: string, id: string, version?: number) =>
  (
    await app.call<Comment[]>(
      person,
      "GET",
      `/designs/${id}/comments${version ? `?version=${String(version)}` : ""}`,
    )
  ).body;
const unread = async (person: string) =>
  (await app.call<Unread[]>(person, "GET", "/messages")).body;
const waiting = async (person: string) =>
  (await app.call<Home>(person, "GET", "/home")).body.namedArchitect?.messages ?? [];

describe("comments", () => {
  it("go both ways on the same words, with who, when, which version and where", async () => {
    const id = await submit();
    const made = await comment("p-alex", id);
    expect(made.status).toBe(201);
    const path = `/designs/${id}/comments/${made.body.id}/replies`;
    expect((await app.call("p-tom", "POST", path, { words: "Sydney only." })).status).toBe(201);
    const section = await storage(id);
    expect(await list("p-tom", id)).toMatchObject([
      {
        ...{ version: 1, heading: "Storage", quote: QUOTE, resolved: null },
        place: { section, nth: 0, changed: false },
        notes: [
          { by: "Alex Reid", side: "architect", mine: false, unread: true, words: "Which region?" },
          { by: "Sam Rivera", side: "team", mine: true, unread: false, words: "Sydney only." },
        ],
      },
    ]);
    const page = await app.call<DesignPage>("p-alex", "GET", `/designs/${id}`);
    expect(page.body.comments).toBe(2);
    expect(page.text).not.toContain("Which region?");
  });

  it("are for the design's own team and the architects, and nobody else", async () => {
    const [id, other] = [await submit(), await submit("Another")];
    const made = (await comment("p-alex", id)).body.id;
    const note = (await list("p-alex", id))[0]?.notes[0]?.id;
    const body = { version: 1, section: await storage(id), quote: QUOTE, words: "Hello" };
    for (const design of [id, "D-9999"]) {
      for (const [method, path, sends] of [
        ["GET", "comments", undefined],
        ["POST", "comments", body],
        ["POST", "comments/read", { upTo: note }],
        ["POST", `comments/${made}/replies`, { words: "Hello" }],
        ["PUT", `comments/${made}/resolved`, { resolved: true }],
      ] as const) {
        const at = `/designs/${design}/${path}`;
        expect(await app.call("p-ana", method, at, sends), at).toMatchObject({
          ...{ status: 404, body: { error: "No such design." } },
        });
        for (const who of ["p-mei", "p-sam", "p-jordan"]) {
          expect((await app.call(who, method, at, sends)).status, `${who} ${at}`).toBe(403);
        }
      }
    }
    // A comment is only reached through its own design.
    for (const comment of [made, "not-an-id"]) {
      const at = `/designs/${other}/comments/${comment}`;
      expect((await app.call("p-alex", "POST", `${at}/replies`, { words: "Hi" })).status).toBe(404);
      expect((await app.call("p-alex", "PUT", `${at}/resolved`, { resolved: true })).status).toBe(
        404,
      );
    }
    expect(await list("p-alex", id)).toMatchObject([{ resolved: null, notes: [{}] }]);
  });

  it("have to be on words that are there, in the latest version", async () => {
    const id = await submit();
    const refused = async (over: object) => {
      const { status, body } = await comment("p-tom", id, over);
      return [status, body.error];
    };
    const gone = "Those words aren't in that part of the design.";
    expect(await refused({ quote: "The zebra ledger is kept in Perth." })).toEqual([409, gone]);
    expect(await refused({ section: "s-99" })).toEqual([409, gone]);
    expect(await refused({ quote: "..." })).toEqual([409, gone]);
    expect((await refused({ words: "  " }))[0]).toBe(400);
    expect((await refused({ quote: "x".repeat(1001) }))[0]).toBe(400);
    await designs(db).resubmit(ORG, id, sent(V1));
    expect(await refused({})).toEqual([409, "Version 2 has come in. Open it, and comment there."]);
    expect(await list("p-tom", id)).toEqual([]);
  });

  it("keep their place in a new version, or say the words have changed", async () => {
    const id = await submit();
    await comment("p-alex", id);
    await comment("p-alex", id, { quote: null, words: "Add a diagram here." });
    await designs(db).resubmit(
      ORG,
      id,
      sent(V1.replace("## Storage", "## Extra\n\nNew.\n\n## Storage")),
    );
    const section = await storage(id);
    expect(await list("p-tom", id)).toMatchObject([
      { version: 1, place: { section, nth: 0, changed: false } },
      { quote: null, place: { section, nth: null, changed: false } },
    ]);
    await designs(db).resubmit(ORG, id, sent(V1.replace("zebra ledger", "ledger")));
    expect(await list("p-tom", id)).toMatchObject([
      { quote: QUOTE, place: { changed: true, nth: null } },
      { place: { changed: false } },
    ]);
    // The first version still shows them where they were, and never one made later.
    await comment("p-tom", id, { version: 3, quote: "The ledger is kept in Sydney." });
    expect(await list("p-tom", id, 1)).toMatchObject([
      { place: { changed: false, nth: 0 } },
      { quote: null },
    ]);
    expect(await list("p-tom", id)).toHaveLength(3);
  });

  it("resolve and open again, from either side, and a resolved one takes no reply", async () => {
    const id = await submit();
    const made = (await comment("p-alex", id)).body.id;
    const at = `/designs/${id}/comments/${made}`;
    const resolve = (person: string, resolved: boolean) =>
      app.call(person, "PUT", `${at}/resolved`, { resolved });
    expect((await resolve("p-tom", true)).status).toBe(204);
    // Asking twice changes nothing, so the first name stays.
    await resolve("p-alex", true);
    expect(await list("p-alex", id)).toMatchObject([{ resolved: { by: "Sam Rivera" } }]);
    expect((await app.call("p-tom", "POST", `${at}/replies`, { words: "Hi" })).status).toBe(409);
    await resolve("p-alex", false);
    expect((await app.call("p-tom", "POST", `${at}/replies`, { words: "Hi" })).status).toBe(201);
    const { rows } = await db.query<{ action: string; detail: object }>(
      "SELECT action, detail FROM audit_log WHERE action LIKE 'design.comment%' ORDER BY id",
    );
    expect(rows.map((row) => row.action)).toEqual([
      "design.comment",
      "design.comment-resolved",
      "design.comment-reopened",
      "design.comment-reply",
    ]);
    expect(JSON.stringify(rows)).not.toMatch(/region|zebra/i);
  });

  it("wait on Home until they're read, answered or resolved", async () => {
    const id = await submit();
    const made = (await comment("p-alex", id)).body.id;
    expect(await unread("p-tom")).toMatchObject([
      { comment: made, by: "Alex Reid", words: "Which region?", finding: null },
    ]);
    const note = (await list("p-tom", id))[0]?.notes[0]?.id;
    await app.call("p-tom", "POST", `/designs/${id}/comments/read`, { upTo: note });
    expect(await unread("p-tom")).toEqual([]);
    expect(await list("p-tom", id)).toMatchObject([{ notes: [{ unread: false }] }]);

    expect(await waiting("p-alex")).toEqual([]);
    await app.call("p-tom", "POST", `/designs/${id}/messages`, { words: "Any news?" });
    const at = `/designs/${id}/comments/${made}`;
    await app.call("p-tom", "POST", `${at}/replies`, { words: "Sydney." });
    // One row for the design, with the newest.
    expect(await waiting("p-alex")).toMatchObject([{ comment: made, words: "Sydney." }]);
    await app.call("p-tom", "PUT", `${at}/resolved`, { resolved: true });
    expect(await waiting("p-alex")).toMatchObject([{ comment: null, words: "Any news?" }]);
  });

  it("are sealed in the database, and nothing there can change or drop one", async () => {
    const id = await submit();
    await comment("p-alex", id, { before: "First line.", after: "Last line." });
    const stored = JSON.stringify([
      (await pg.query("SELECT * FROM design_comments")).rows,
      (await pg.query("SELECT * FROM comment_notes")).rows,
    ]);
    expect(stored).toContain("sealed.v1.");
    expect(stored).not.toMatch(/zebra|Storage|region|First line|Last line/);
    for (const change of [
      "UPDATE comment_notes SET words = 'x'",
      "DELETE FROM comment_notes",
      "UPDATE design_comments SET quote = 'x'",
      "UPDATE design_comments SET heading = '', quote = NULL, before_words = '', after_words = '', words_deleted = true",
      "DELETE FROM design_comments",
    ]) {
      await expect(db.exec(change), change).rejects.toThrow();
    }
  });

  it("lose the design's words when it does, and go once they're as old", async () => {
    const id = await submit();
    await comment("p-alex", id);
    const age = async (sql: string) => {
      const tables = ["design_versions", "comment_notes"];
      const triggers = (way: string) =>
        db.exec(tables.map((name) => `ALTER TABLE ${name} ${way} TRIGGER USER;`).join(" "));
      await triggers("DISABLE");
      await db.exec(sql);
      await triggers("ENABLE");
      await db.exec("UPDATE daily_jobs SET ran_on = NULL");
      await runDaily(db, memoryStore());
    };
    await db.query("UPDATE organisations SET keep_designs_days = 30 WHERE id = $1", [ORG]);
    // Not whole, so it isn't waiting for a review.
    await age(
      `UPDATE design_versions SET missing = '["data"]', submitted_at = now() - interval '40 days'`,
    );
    expect(await list("p-tom", id)).toMatchObject([
      { heading: "", quote: null, place: null, notes: [{ words: "Which region?" }] },
    ]);
    expect((await comment("p-tom", id, { section: "s-1" })).status).toBe(409);
    await age("UPDATE comment_notes SET written_at = now() - interval '40 days'");
    expect(await list("p-tom", id)).toEqual([]);
    const { rows } = await db.query(
      "SELECT detail FROM audit_log WHERE action = 'design.comments-deleted'",
    );
    expect(rows).toEqual([{ detail: { design: id, comments: 1, days: 30 } }]);
  });
});

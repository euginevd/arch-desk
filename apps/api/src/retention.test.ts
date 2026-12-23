// How long designs are kept (docs/security.md 4): what goes, what stays, and what can't go.
import * as good from "@arch-desk/schemas/samples";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "./db.ts";
import type { DesignPage } from "./design-view.ts";
import { type Decision, designs, sha256 } from "./designs.ts";
import { type FileStore, memoryStore } from "./files.ts";
import { retention, runDaily } from "./retention.ts";
import { testDb } from "./testing.ts";
import { sampleRules } from "./testing-designs.ts";
import { workApp } from "./testing-work.ts";

const ORG = "health-assist";
const DAY = 86_400_000;
let db: Db;
let files: FileStore;
let app: ReturnType<typeof workApp>;
beforeEach(async () => {
  db = await testDb();
  files = memoryStore();
  app = workApp(db);
  await sampleRules(db, ORG);
});
afterEach(async () => {
  await db.close();
});

/** A design with one file, its review drafted, and signed or sent back when asked. */
async function design(end: "signed" | "sent-back" | "drafted" | "not-whole" = "signed") {
  const store = designs(db);
  const text = `${good.design.text}\n\nThe zebra ledger for ${end}.`;
  const file = { name: "design.md", ...(await files.put(ORG, new TextEncoder().encode(text))) };
  const { id } = await store.submit(
    ORG,
    { name: `Design ${end}`, teamId: "claims", aiSystem: true },
    {
      ...good.design,
      text,
      files: [file],
      byId: "p-tom",
      missing: end === "not-whole" ? ["data"] : [],
    },
  );
  if (end === "not-whole") return { id, text, file, decision: "" };
  const review = await store.startReview(ORG, id, 1, good.review.rules);
  await db.query(
    `INSERT INTO job_steps (job_id, step, result, attempts)
     SELECT id, 'plan', '"the zebra ledger"', 1 FROM jobs WHERE ref = $1`,
    [review.id],
  );
  const { draftedBy, draftedAt } = good.decision;
  const decision = await store.draft(review, [], {
    ...{ draftedBy, draftedAt, conditions: [], summary: "It works.", tradeOffs: [] },
    ...{ result: "approve", openPoints: [], agents: ["security-architect@1.0.0"], models: ["m"] },
  });
  if (end === "signed") {
    const by = { byId: "p-alex", byName: "Alex Reid" };
    await store.sign(ORG, decision, { result: "approve", conditions: [], reasons: "Fine.", ...by });
  }
  if (end === "sent-back") {
    await store.sendBack(ORG, decision, { reasons: "Not yet.", byId: "p-alex" });
  }
  return { id, text, file, decision };
}
const page = async (id: string) =>
  (await app.call<DesignPage>("p-alex", "GET", `/designs/${id}`)).body;
const text = async (id: string) => (await designs(db).version(ORG, id))?.text;
/** Makes everything this many days older. Triggers keep these dates as they were, so they go off. */
async function age(days: number) {
  const tables = ["design_versions", "decision_records"];
  const triggers = (way: string) =>
    db.exec(tables.map((name) => `ALTER TABLE ${name} ${way} TRIGGER USER;`).join(" "));
  await triggers("DISABLE");
  await db.query(
    "UPDATE design_versions SET submitted_at = submitted_at - make_interval(days => $1)",
    [days],
  );
  await db.query(
    "UPDATE decision_records SET decided_at = decided_at - make_interval(days => $1)",
    [days],
  );
  await triggers("ENABLE");
}
/** The day's job, this many days on. Every file kept so far is more than a day old by then. */
async function after(days: number) {
  await age(days);
  await db.query("UPDATE daily_jobs SET ran_on = NULL");
  const later = (when: Date) => new Date(when.getTime() + 2 * DAY);
  return runDaily(db, {
    ...files,
    olderThan: (orgId, when) => files.olderThan(orgId, later(when)),
    remove: (orgId, sha, when) => files.remove(orgId, sha, later(when)),
  });
}

describe("designs older than the limit", () => {
  it("are all kept until an organisation sets one", async () => {
    const { id, text: words, file } = await design();
    expect(await after(4000)).toBe(0);
    expect(await text(id)).toBe(words);
    expect(await files.get(ORG, file.sha256)).toBeTruthy();
  });

  it("lose their text and files, and keep the record, the pack and the fingerprint", async () => {
    const { id, text: words, file, decision } = await design();
    const record = await designs(db).decision(ORG, decision);
    const pack = await designs(db).pack(ORG, decision);
    await retention(db).set(ORG, 90, "p-jordan");
    expect(await after(89)).toBe(0);
    expect(await text(id)).toBe(words);

    expect(await after(2)).toBe(1);
    expect(await text(id)).toBe("");
    await expect(files.get(ORG, file.sha256)).rejects.toThrow(/No such file/);
    expect((await db.query("SELECT * FROM job_steps")).rows).toEqual([]);
    expect(await designs(db).pack(ORG, decision)).toEqual(pack);
    const kept = await designs(db).decision(ORG, decision);
    expect(kept?.sha256).toBe(record?.sha256);
    expect(kept?.record.versions.designSha256).toBe(sha256(words));

    const shown = await page(id);
    expect(shown.textDeleted?.sha256).toBe(sha256(words));
    expect(shown).toMatchObject({ files: [{ name: "design.md" }] });
    const { rows } = await db.query<{ actor_id: string | null; detail: unknown }>(
      "SELECT actor_id, detail FROM audit_log WHERE action = 'design.text-deleted'",
    );
    expect(rows).toEqual([
      { actor_id: null, detail: { design: id, version: 1, sha256: sha256(words), days: 90 } },
    ]);
  });

  it("take what seemed meant for the AI with them, and any draft nobody sent", async () => {
    const { id } = await design();
    await db.exec("ALTER TABLE design_versions DISABLE TRIGGER USER");
    await db.query('UPDATE design_versions SET steering = \'[{"quote":"zebra"}]\'');
    await db.exec("ALTER TABLE design_versions ENABLE TRIGGER USER");
    await db.query(
      `INSERT INTO solution_drafts (org_id, person_id, team_id, name, updated_at)
       VALUES ($1, 'p-tom', 'claims', 'Old', now() - interval '91 days'),
              ($1, 'p-tom', 'claims', 'New', now())`,
      [ORG],
    );
    await retention(db).set(ORG, 90, "p-jordan");
    expect(await after(91)).toBe(1);
    const { rows } = await db.query("SELECT steering FROM design_versions WHERE design_id = $1", [
      id,
    ]);
    expect(rows).toEqual([{ steering: [] }]);
    expect((await db.query("SELECT name FROM solution_drafts")).rows).toEqual([{ name: "New" }]);
  });

  it("go when they were sent back, or never got past intake", async () => {
    const [back, part] = [await design("sent-back"), await design("not-whole")];
    await retention(db).set(ORG, 30, "p-jordan");
    expect(await after(31)).toBe(2);
    expect([await text(back.id), await text(part.id)]).toEqual(["", ""]);
  });

  it("stay while they're being reviewed or waiting to be, and the database won't let go either", async () => {
    const open = await design("drafted");
    const waiting = await designs(db).submit(
      ORG,
      { name: "Waiting", teamId: "claims", aiSystem: false },
      { ...good.design, missing: [], files: [], byId: "p-tom" },
    );
    await retention(db).set(ORG, 30, "p-jordan");
    expect(await after(400)).toBe(0);
    expect(await text(open.id)).toBe(open.text);
    expect(await text(waiting.id)).toBe(good.design.text);
    await expect(
      db.query(
        "UPDATE design_versions SET body = '', parts = '{}', text_deleted_at = now() WHERE design_id = $1",
        [open.id],
      ),
    ).rejects.toThrow(/still being reviewed/);
  });

  it("change in no other way", async () => {
    const { id } = await design();
    for (const change of [
      "body = 'Other words'",
      "body = '', parts = '{}'",
      "body = '', parts = '{}', text_deleted_at = now(), sha256 = repeat('a', 64)",
      "body = 'Some', parts = '{}', text_deleted_at = now()",
    ]) {
      await expect(
        db.query(`UPDATE design_versions SET ${change} WHERE design_id = $1`, [id]),
      ).rejects.toThrow(/only ever added/);
    }
    await expect(db.query("DELETE FROM design_versions")).rejects.toThrow(/only ever added/);
  });

  it("keep a file that another design still needs, and one just sent in", async () => {
    const old = await design();
    await retention(db).set(ORG, 30, "p-jordan");
    const bytes = new TextEncoder().encode(old.text);
    await after(31);
    await expect(files.get(ORG, old.file.sha256)).rejects.toThrow();
    // Sent again as another design: the same file, now named by a version that has its text.
    const again = { name: "design.md", ...(await files.put(ORG, bytes)) };
    await designs(db).submit(
      ORG,
      { name: "Again", teamId: "claims", aiSystem: true },
      { ...good.design, text: old.text, missing: [], files: [again], byId: "p-tom" },
    );
    await db.query("UPDATE daily_jobs SET ran_on = NULL");
    expect(await runDaily(db, files)).toBe(0);
    expect(await files.get(ORG, again.sha256)).toBeTruthy();
    expect(await after(1)).toBe(0);
    expect(await files.get(ORG, again.sha256)).toBeTruthy();
  });

  it("are cleared once a day, however many servers look", async () => {
    await design();
    await retention(db).set(ORG, 30, "p-jordan");
    await age(40);
    const runs = await Promise.all([runDaily(db, files), runDaily(db, files)]);
    expect(runs.sort()).toEqual([1, null]);
    expect(await runDaily(db, files)).toBeNull();
  });
});

describe("what people wrote to each other", () => {
  const say = async (id: string, words: string) =>
    (await app.call<{ id: string }>("p-tom", "POST", `/designs/${id}/messages`, { words })).body.id;
  const left = async () =>
    (await db.query<{ design_id: string }>("SELECT design_id FROM design_messages ORDER BY n")).rows
      .map((row) => row.design_id)
      .join(" ");
  const older = async (id: string, days: number) => {
    await db.exec("ALTER TABLE design_messages DISABLE TRIGGER USER");
    await db.query(
      "UPDATE design_messages SET written_at = written_at - make_interval(days => $2) WHERE id = $1",
      [id, days],
    );
    await db.exec("ALTER TABLE design_messages ENABLE TRIGGER USER");
  };

  it("goes once it's as old as designs are kept, and never while one is being reviewed", async () => {
    const [signed, open] = [await design(), await design("drafted")];
    const old = await say(signed.id, "How long do you need?");
    await app.call("p-alex", "POST", `/designs/${signed.id}/messages/read`, { upTo: old });
    await say(signed.id, "And one from today.");
    await older(old, 40);
    await older(await say(open.id, "Still being reviewed."), 40);
    expect(await after(0)).toBe(0);
    expect(await left()).toBe(`${signed.id} ${signed.id} ${open.id}`);

    await retention(db).set(ORG, 30, "p-jordan");
    await after(0);
    expect(await left()).toBe(`${signed.id} ${open.id}`);
    expect((await db.query("SELECT 1 FROM message_reads")).rows).toEqual([]);
    const { rows } = await db.query(
      "SELECT actor_id, detail FROM audit_log WHERE action = 'design.messages-deleted'",
    );
    expect(rows).toEqual([
      { actor_id: null, detail: { design: signed.id, messages: 1, days: 30 } },
    ]);
  });
});

describe("once a design's text has gone", () => {
  it("nobody can quote it, ask about it or start on it", async () => {
    const { id } = await design();
    await retention(db).set(ORG, 30, "p-jordan");
    await after(31);
    const shown = await page(id);
    expect(shown.asking).toMatchObject({
      open: false,
      says: expect.stringContaining("deleted") as unknown,
    });
    const miss = await app.call("p-alex", "POST", `/reviews/${shown.review?.id ?? ""}/misses`, {
      ...{ rule: null, level: "low", agent: "security-architect", title: "A", where: "Data" },
      ...{ quote: "the customer's name to a model", why: "B", fix: null },
    });
    expect(miss).toMatchObject({
      status: 409,
      body: { error: expect.stringContaining("deleted") as unknown },
    });
    const signed = await app.call<Decision[]>("p-sam", "GET", "/decisions");
    expect(signed.body).toHaveLength(1);
  });
});

describe("the setting", () => {
  const put = (days: unknown, person = "p-jordan") =>
    app.call(person, "PUT", "/settings/retention", { days });

  it("is the administrator's, within its bounds, and in the audit log", async () => {
    expect((await app.call("p-jordan", "GET", "/settings/retention")).body).toEqual({
      ...{ least: 30, most: 3650, days: null, due: 0 },
    });
    for (const days of [29, 3651, 30.5, "90", undefined])
      expect((await put(days)).status).toBe(400);
    expect((await put(90, "p-alex")).status).toBe(403);
    expect((await put(90)).body).toMatchObject({ days: 90 });
    expect((await put(90)).status).toBe(200);
    expect((await put(null)).body).toMatchObject({ days: null });
    const { rows } = await db.query<{ detail: unknown }>(
      "SELECT detail FROM audit_log WHERE action = 'workspace.retention' ORDER BY id",
    );
    expect(rows.map((row) => row.detail)).toEqual([
      { from: null, to: 90 },
      { from: 90, to: null },
    ]);
  });

  it("says how many designs a limit would delete, before it's saved", async () => {
    await design();
    await age(40);
    const due = async (days: number) =>
      (
        await app.call<{ due: number }>(
          "p-jordan",
          "GET",
          `/settings/retention?days=${String(days)}`,
        )
      ).body.due;
    expect([await due(30), await due(60)]).toEqual([1, 0]);
  });
});

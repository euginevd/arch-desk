// A draft shared with others on the team: who can open it, what they can do, and what happens when
// two of them are on the same section.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "./db.ts";
import type { DraftView } from "./drafts.ts";
import { testDb } from "./testing.ts";
import { workApp } from "./testing-work.ts";

const SAM = "p-tom";
const CASEY = "p-casey";
const ALEX = "p-alex";
let db: Db;
let app: ReturnType<typeof workApp>;
beforeEach(async () => {
  db = await testDb();
  app = workApp(db);
});
afterEach(() => db.close());

const call = (who: string, method: string, path: string, body?: unknown) =>
  app.call<DraftView & { error?: string }>(who, method, path, body);
const text = (draft: DraftView, id: string) => draft.sections.find((each) => each.id === id)?.text;

/** Sam's draft, with a name and a summary. */
async function started() {
  const { body } = await call(SAM, "POST", "/drafts", {});
  const path = `/drafts/${body.id}`;
  await call(SAM, "PUT", path, { name: "Alert triage", team: body.team.id, aiSystem: true });
  await call(SAM, "PUT", `${path}/sections/summary`, { text: "Sorts alerts." });
  return path;
}
const share = (path: string, person = CASEY, who = SAM) =>
  call(who, "PUT", `${path}/people/${person}`);

describe("a shared draft", () => {
  it("opens for a teammate once it's shared, and shuts again when it isn't", async () => {
    const path = await started();
    expect((await call(CASEY, "GET", path)).status).toBe(404);

    const { body } = await share(path);
    expect(body.sharing).toMatchObject({ mine: true, with: [{ id: CASEY }] });
    expect(body.sharing.others.map((each) => each.id)).not.toContain(CASEY);
    const theirs = await call(CASEY, "GET", path);
    expect(theirs.body.sharing).toMatchObject({ mine: false, by: { id: SAM }, others: [] });
    const list = await app.call<{ by: string | null }[]>(CASEY, "GET", "/drafts");
    expect(list.body).toMatchObject([{ name: "Alert triage", by: "Sam Rivera" }]);
    expect((await app.call(SAM, "GET", "/drafts")).body).toMatchObject([{ by: null }]);

    await call(SAM, "DELETE", `${path}/people/${CASEY}`);
    expect((await call(CASEY, "GET", path)).status).toBe(404);
    expect((await call(CASEY, "PUT", `${path}/sections/summary`, { text: "No" })).status).toBe(404);
  });

  it("goes only to people who write the team's designs", async () => {
    const path = await started();
    for (const person of [ALEX, SAM, "p-nobody"]) {
      expect((await share(path, person)).status, person).toBeGreaterThanOrEqual(400);
    }
    await share(path);
    await db.query("DELETE FROM project_team_members WHERE person_id = $1", [CASEY]);
    expect((await call(CASEY, "GET", path)).status).toBe(404);
  });

  it("lets a teammate change it, but not share, check, submit or delete it", async () => {
    const path = await started();
    await share(path);
    const wrote = await call(CASEY, "PUT", `${path}/sections/data`, { text: "Names." });
    expect(wrote.status).toBe(200);
    const { body } = await call(SAM, "GET", path);
    expect(text(body, "data")).toBe("Names.");
    expect(body.sections.find((each) => each.id === "data")?.changedBy).toBe("Casey Morgan");
    expect(body.sections.find((each) => each.id === "summary")?.changedBy).toBeNull();

    for (const [method, to, sent] of [
      ["PUT", `/people/${SAM}`],
      ["DELETE", `/people/${CASEY}`],
      ["POST", "/send", { correct: true }],
      ["DELETE", ""],
    ] as const) {
      const { status } = await call(CASEY, method, `${path}${to}`, sent);
      expect(status, `${method} ${to}`).toBeGreaterThanOrEqual(400);
    }
    expect((await call(SAM, "GET", path)).body.sharing.with).toHaveLength(1);
  });

  it("never writes over words someone hasn't seen", async () => {
    const path = await started();
    await share(path);
    const summary = `${path}/sections/summary`;
    await call(CASEY, "PUT", summary, { text: "Sorts and closes alerts.", was: "Sorts alerts." });
    const late = await call(SAM, "PUT", summary, { text: "Mine", was: "Sorts alerts." });
    expect(late.status).toBe(409);
    expect(late.body.error).toMatch(/Someone changed this section/);
    // Another section isn't in the way.
    expect((await call(SAM, "PUT", `${path}/sections/data`, { text: "A", was: null })).status).toBe(
      200,
    );
    expect(text((await call(SAM, "GET", path)).body, "summary")).toBe("Sorts and closes alerts.");
  });

  it("is submitted only as it was read", async () => {
    const path = await started();
    const { body } = await share(path);
    await call(CASEY, "PUT", `${path}/sections/data`, { text: "Names." });
    const sent = await call(SAM, "POST", `${path}/send`, { correct: true, read: body.updatedAt });
    expect(sent.status).toBe(409);
    expect(sent.body.error).toMatch(/while you were reading it/);
  });

  it("keeps the private check with the person who started it", async () => {
    const path = await started();
    const { body } = await share(path);
    await db.query(
      `INSERT INTO draft_turns (draft_id, org_id, checks, status, answer)
       VALUES ($1, 'health-assist', true, 'done', '{"of": "x", "points": []}')`,
      [body.id],
    );
    expect((await call(SAM, "GET", path)).body.check).not.toBeNull();
    const theirs = (await call(CASEY, "GET", path)).body;
    expect(theirs.check).toBeNull();
    expect(theirs.turns).toEqual([]);
  });

  it("is in the audit log, by name", async () => {
    const path = await started();
    await share(path);
    await call(SAM, "DELETE", `${path}/people/${CASEY}`);
    const log = await app.call<{ entries: { what: string }[] }>("p-sam", "GET", "/audit");
    const said = log.body.entries.map((each) => each.what);
    expect(said).toContain("Shared a draft with Casey Morgan");
    expect(said).toContain("Stopped sharing a draft with Casey Morgan");
  });
});

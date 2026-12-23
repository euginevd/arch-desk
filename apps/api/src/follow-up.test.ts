// What follows a decision: its conditions, how a gap was decided before, and what a version changed.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "./db.ts";
import { loadConfig } from "./config.ts";
import { startDemo } from "./demo.ts";
import { memoryStore } from "./files.ts";
import { type Changes, type ConditionView, differing, type Precedent } from "./follow-up.ts";
import { testDb } from "./testing.ts";
import { workCaller } from "./testing-work.ts";

const SEEDED = loadConfig({
  ENVIRONMENT: "local",
  SESSION_KEY: "s".repeat(64),
  DATA_KEY: "k".repeat(64),
  WEB_ORIGINS: "https://desk.example.org",
  DATABASE_URL: "postgres://not-used-in-tests",
  LOCAL_SIGN_IN: "true",
  SEED_DEMO: "true",
});

let db: Db;
let call: ReturnType<typeof workCaller>;
beforeEach(async () => {
  db = await testDb();
  call = workCaller(db);
  await startDemo(SEEDED, db, memoryStore());
});
afterEach(() => db.close());

const conditions = async () => (await call<ConditionView[]>("p-alex", "GET", "/conditions")).body;

describe("conditions", () => {
  it("are followed until someone says what showed they were met, once", async () => {
    const [first, ...rest] = await conditions();
    expect(first).toMatchObject({ design: { name: "Branch roster" }, state: "soon", daysLeft: 9 });
    expect(rest.map((each) => each.state)).toEqual(["later", "later"]);
    const at = `/decisions/${first?.decisionId ?? ""}/conditions/1/done`;
    expect((await call("p-alex", "POST", at, { proof: " " })).status).toBe(400);
    expect((await call("p-tom", "POST", at, { proof: "Done." })).status).toBe(403);
    const proof = "The restore ran on Monday.";
    expect((await call("p-alex", "POST", at, { proof })).status).toBe(204);
    expect((await call("p-priya", "POST", at, { proof })).status).toBe(409);
    expect((await conditions()).at(-1)).toMatchObject({
      design: { name: "Branch roster" },
      state: "done",
      done: { by: "Alex Reid", proof },
    });
    await expect(db.query("DELETE FROM conditions_done")).rejects.toThrow(/only ever added/);
    const missing = at.replace("/1/", "/7/");
    expect((await call("p-alex", "POST", missing, { proof })).status).toBe(404);
  });
});

describe("the brief beside a design", () => {
  const brief = async (id: string, version: number) =>
    (
      await call<{ changes: Changes | null; precedents: Precedent[] }>(
        "p-alex",
        "GET",
        `/designs/${id}/versions/${String(version)}/brief`,
      )
    ).body;

  it("says what changed since the version before, and how the same gap was decided", async () => {
    const { changes, precedents } = await brief("D-0006", 2);
    expect(changes).toMatchObject({ since: 1, of: 7, fixed: 1, fresh: 3 });
    expect(changes?.sections).toEqual([
      {
        heading: "Data",
        before: "The drafting agent uses a model hosted overseas, and is sent the customer's name.",
        after: "Everything runs in Sydney, with a second copy in Melbourne.",
      },
    ]);
    expect(precedents).toEqual([
      expect.objectContaining({
        design: expect.objectContaining({ name: "Branch roster" }) as unknown,
        rule: "PAT-901",
        result: "approve-with-conditions",
      }),
    ]);
    expect(precedents[0]?.acceptedUntil).toMatch(/^20/);
    expect((await brief("D-0006", 1)).changes).toBeNull();
    expect((await call("p-alex", "GET", "/designs/D-0006/versions/9/brief")).status).toBe(404);
  });

  it("compares sentences, not whole sections", () => {
    expect(differing("One. Two. Three.", "One. Four. Three.")).toEqual({
      before: "Two.",
      after: "Four.",
    });
  });
});

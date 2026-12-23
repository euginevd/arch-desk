// What follows a decision: its conditions, how a gap was decided before, and what a version changed.
import type { Candidate } from "./accountable.ts";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "./db.ts";
import { loadConfig } from "./config.ts";
import { startDemo } from "./demo.ts";
import { memoryStore } from "./files.ts";
import { type Changes, type ConditionView, differing, type Precedent } from "./follow-up.ts";
import type { Home } from "./home.ts";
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
  it("close on the team's evidence and an architect's word, with a named owner", async () => {
    const [first, ...rest] = await conditions();
    expect(first).toMatchObject({
      ...{ design: { name: "Branch roster" }, state: "soon", accountable: null, evidence: [] },
    });
    expect(rest.map((each) => each.state)).toEqual(["later", "later"]);
    // The nearest one is another team's, so Sam's own is the one to follow.
    const theirs = rest.find((each) => each.design.name === "Card order tracker");
    const [decision, n] = [theirs?.decisionId ?? "", theirs?.n ?? 0];
    const at = `/decisions/${decision}/conditions/${String(n)}`;
    const proof = "The order lookup refused another customer's number.";
    const done = (body: object = { proof }) => call("p-alex", "POST", `${at}/done`, body);

    expect((await done({ proof: " " })).status).toBe(400);
    expect((await call("p-tom", "POST", `${at}/done`, { proof })).status).toBe(403);
    // No owner, then no evidence.
    expect((await done()).status).toBe(409);
    const owners = (await call<Candidate[]>("p-alex", "GET", "/owners")).body;
    expect(owners.find((each) => each.id === "p-tom")).toMatchObject({ name: "Sam Rivera" });
    expect((await call("p-alex", "PUT", `${at}/owner`, { person: "p-nobody" })).status).toBe(404);
    expect((await call("p-alex", "PUT", `${at}/owner`, { person: "p-tom" })).status).toBe(204);
    expect((await done()).status).toBe(409);

    const give = (person: string, note: string, path = at) =>
      call(person, "POST", `${path}/evidence`, { note, reference: "CHG-1204" });
    const other = `/decisions/${first?.decisionId ?? ""}/conditions/1`;
    expect((await give("p-tom", "Done.", other)).status).toBe(404);
    expect((await give("p-alex", "Done.")).status).toBe(403);
    expect((await give("p-tom", "It's been tested.")).status).toBe(204);
    const more = () => call("p-alex", "POST", `${at}/ask-more`, { note: "Which test?" });
    expect((await more()).status).toBe(204);
    expect((await more()).status).toBe(409);
    expect((await done()).status).toBe(409);
    expect((await give("p-tom", "The report is attached to the change.")).status).toBe(204);

    const own = (
      await call<ConditionView[]>("p-tom", "GET", `/designs/${theirs?.design.id ?? ""}/conditions`)
    ).body;
    expect(own.map((each) => each.evidence.map(({ kind, by }) => [kind, by]))).toEqual([
      [
        ["evidence", "Sam Rivera"],
        ["more", "Alex Reid"],
        ["evidence", "Sam Rivera"],
      ],
    ]);
    expect((await done()).status).toBe(204);
    expect((await done()).status).toBe(409);
    expect((await give("p-tom", "Again.")).status).toBe(409);
    expect((await conditions()).at(-1)).toMatchObject({
      ...{ state: "done", accountable: { name: "Sam Rivera" } },
      done: { by: "Alex Reid", proof },
    });
    const csv = (await call("p-alex", "GET", "/decisions/export")).text;
    expect(csv).toContain("Owner: Sam Rivera (Project lead).");
    expect(csv).toContain("Evidence: CHG-1204; CHG-1204.");
    expect(csv).toContain("confirmed by Alex Reid");
    for (const table of ["conditions_done", "condition_evidence", "accountable_owners"]) {
      await expect(db.query(`DELETE FROM ${table}`)).rejects.toThrow(/only ever added/);
    }
    const missing = `/decisions/${decision}/conditions/7/done`;
    expect((await call("p-alex", "POST", missing, { proof })).status).toBe(404);
  });
});

describe("evidence the team owes", () => {
  const asked = async (person: string) =>
    ((await call<Home>(person, "GET", "/home")).body.projectTeam?.waiting ?? []).filter(
      (each) => each.kind === "condition",
    );

  it("is on Home when it's due soon, or when an architect asks for more", async () => {
    const [soon, ...rest] = await conditions();
    const theirs = rest.find((each) => each.design.name === "Card order tracker");
    // Sam's isn't due for a while, so it can wait.
    expect(await asked("p-tom")).toEqual([]);
    const { rows } = await db.query<{ id: string; team_id: string }>(
      "SELECT id, team_id FROM designs WHERE id = ANY($1::text[])",
      [[soon?.design.id, theirs?.design.id]],
    );
    const team = (id?: string) => rows.find((each) => each.id === id)?.team_id;
    await db.query(
      "INSERT INTO project_team_members (team_id, person_id) VALUES ($1, 'p-tom') ON CONFLICT DO NOTHING",
      [team(soon?.design.id)],
    );
    expect(await asked("p-tom")).toMatchObject([
      {
        design: { name: "Branch roster" },
        title: "Add evidence for 1 condition",
        detail: `Due in ${String(soon?.daysLeft)} days: ${soon?.text ?? ""}`,
      },
    ]);

    const at = `/decisions/${theirs?.decisionId ?? ""}/conditions/${String(theirs?.n)}`;
    const give = () => call("p-tom", "POST", `${at}/evidence`, { note: "It's been tested." });
    await give();
    expect(await asked("p-tom")).toHaveLength(1);
    await call("p-alex", "POST", `${at}/ask-more`, { note: "Which test?" });
    expect(
      (await asked("p-tom")).find((each) => each.design.id === theirs?.design.id),
    ).toMatchObject({
      title: "Add more evidence for 1 condition",
      detail: "Alex Reid needs more: Which test?",
      from: "Alex Reid",
    });
    await give();
    expect(await asked("p-tom")).toHaveLength(1);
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

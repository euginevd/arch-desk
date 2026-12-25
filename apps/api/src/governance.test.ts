// What the chief architect checks with: the auditor pack, who has an exception to a standard, and the
// record behind an audit entry. It runs on the sample designs, which are made up.
import { partsOf } from "../../../packages/checks/src/zip.ts";
import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { loadConfig } from "./config.ts";
import type { Db } from "./db.ts";
import { startDemo } from "./demo.ts";
import type { Decision, ExceptionView } from "./designs.ts";
import { memoryStore } from "./files.ts";
import { createApp } from "./app.ts";
import { signSession } from "./session.ts";
import { WORK } from "./audiences.ts";
import { oldArchitect, testDb } from "./testing.ts";
import { workCaller } from "./testing-work.ts";
import { today } from "./today.ts";

const SEEDED = loadConfig({
  ENVIRONMENT: "local",
  SESSION_KEY: "s".repeat(64),
  DATA_KEY: "k".repeat(64),
  WEB_ORIGINS: "https://desk.example.org",
  DATABASE_URL: "postgres://not-used-in-tests",
  LOCAL_SIGN_IN: "true",
  SEED_DEMO: "true",
});
const SIGNED = "/decisions?status=signed,superseded,rejected";

let db: Db;
let call: ReturnType<typeof workCaller>;
beforeEach(async () => {
  db = await testDb();
  call = workCaller(db);
  await startDemo(SEEDED, db, memoryStore());
});
afterEach(() => db.close());

/** The pack as a browser gets it, each file by its name. */
async function pack(person: string, from: string, to: string) {
  const response = await createApp(SEEDED, db).request(
    `/api/work/decisions/auditor-pack?from=${from}&to=${to}`,
    { headers: { Cookie: `${WORK.cookie}=${await signSession(person, WORK, SEEDED)}` } },
  );
  expect(response.status).toBe(200);
  expect(response.headers.get("Content-Type")).toBe("application/zip");
  const parts = partsOf(new Uint8Array(await response.arrayBuffer())) ?? [];
  return new Map(parts.map((part) => [part.name, part.open(5_000_000).toString("utf8")]));
}

describe("the auditor pack", () => {
  it("has every decision signed in the period, each one's evidence as signed, and its print", async () => {
    const signed = (await call<Decision[]>("p-grace", "GET", SIGNED)).body;
    expect(signed.length).toBeGreaterThan(1);
    const files = await pack("p-grace", today(-400), today());
    const rows = files.get("signed-decisions.csv") ?? "";
    for (const { record } of signed) {
      expect(rows).toContain(record.id);
      const own = await call("p-grace", "GET", `/decisions/${record.id}/pack`);
      if (own.status === 200) expect(files.get(`evidence-packs/${record.id}.html`)).toBe(own.text);
      else expect(files.get("README.txt")).toContain(record.id);
    }
    const sums = (files.get("SHA256SUMS.txt") ?? "").trimEnd().split("\n");
    expect(sums).toHaveLength(files.size - 1);
    for (const line of sums) {
      const [sum, name = ""] = line.split("  ");
      expect(
        createHash("sha256")
          .update(files.get(name) ?? "")
          .digest("hex"),
        name,
      ).toBe(sum);
    }
    const { rows: logged } = await db.query(
      "SELECT actor_id, detail FROM audit_log WHERE action = 'decision.auditor-pack'",
    );
    expect(logged).toEqual([
      {
        actor_id: "p-grace",
        detail: { from: today(-400), to: today(), count: signed.length },
      },
    ]);
  });

  it("counts both end days where records are signed, and leaves out the rest", async () => {
    const signed = (await call<Decision[]>("p-grace", "GET", SIGNED)).body;
    const dayOf = ({ record }: Decision) =>
      new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Sydney" }).format(
        new Date(record.signature?.at ?? 0),
      );
    const day = dayOf(signed[0] as Decision);
    const rows = (await pack("p-grace", day, day)).get("signed-decisions.csv") ?? "";
    for (const each of signed) {
      expect(rows.includes(`\r\n${each.record.id},`), each.record.id).toBe(dayOf(each) === day);
    }
  });

  it("refuses an empty period, dates that make no sense, and a project team", async () => {
    const get = (person: string, query: string) =>
      call(person, "GET", `/decisions/auditor-pack?${query}`);
    expect((await get("p-grace", "from=2001-01-01&to=2001-03-31")).status).toBe(404);
    expect((await get("p-grace", "from=2026-03-31&to=2026-01-01")).status).toBe(400);
    expect((await get("p-grace", "from=soon&to=2026-01-01")).status).toBe(400);
    expect((await get("p-grace", "")).status).toBe(400);
    expect((await get("p-tom", "from=2026-01-01&to=2026-12-31")).status).toBe(403);
    const { rows } = await db.query(
      "SELECT 1 FROM audit_log WHERE action = 'decision.auditor-pack'",
    );
    expect(rows).toEqual([]);
  });
});

describe("a standard's exceptions", () => {
  it("name who has one and until when, for someone who can read exceptions", async () => {
    const all = (await call<ExceptionView[]>("p-grace", "GET", "/exceptions")).body;
    const live = all.filter((each) => each.state !== "closed");
    const one = live[0];
    if (!one) throw new Error("The samples have no exception that stands");
    type Rules = { rules: { id: string; exceptions: { id: string }[] | null }[] };
    const rules = (await call<Rules>("p-grace", "GET", "/standards")).body.rules;
    const listed = rules.flatMap((each) => each.exceptions ?? []).map((each) => each.id);
    const known = live.filter((each) => rules.some((rule) => rule.id === each.rule));
    expect(listed.sort()).toEqual(known.map((each) => each.id).sort());
    expect((await call("p-grace", "GET", `/standards/${one.rule}`)).body.exceptions).toContainEqual(
      {
        ...{ id: one.id, designName: one.designName, team: one.team, riskOwner: one.riskOwner },
        ...{ endsOn: one.endsOn, state: one.state, daysLeft: one.daysLeft },
      },
    );
    for (const person of ["p-tom", "p-mei"]) {
      expect((await call(person, "GET", `/standards/${one.rule}`)).body.exceptions).toBeNull();
    }
  });
});

describe("the record behind an audit entry", () => {
  interface Log {
    entries: { action: string; what: string; record: { kind: string; id: string } | null }[];
  }
  const add = (action: string, detail: object) =>
    db.query(
      "INSERT INTO audit_log (org_id, action, detail) VALUES ('health-assist', $1, $2::jsonb)",
      [action, JSON.stringify(detail)],
    );
  const newest = async (person: string) =>
    (await call<Log>(person, "GET", "/audit")).body.entries[0]?.record;

  it("is one this person can open, and never a draft or a design for an old architect", async () => {
    const chief = await oldArchitect(db);
    const [signed] = (await call<Decision[]>("p-grace", "GET", SIGNED)).body;
    const [draft] = (await call<Decision[]>("p-alex", "GET", "/decisions?status=draft")).body;
    if (!signed || !draft) throw new Error("The samples need a signed decision and a draft");
    const { id, designId, versions } = signed.record;
    await add("decision.pack", { decision: id });
    expect(await newest(chief)).toEqual({ kind: "decision", id });
    // They can't open the design, so it's the decision on that version.
    await add("design.submit", { design: designId, version: versions.design });
    expect(await newest(chief)).toEqual({ kind: "decision", id });
    await add("decision.edit", { decision: draft.record.id, design: draft.record.designId });
    expect(await newest(chief)).toBeNull();
    await add("workspace.name", { to: "New" });
    expect(await newest(chief)).toBeNull();
    // Someone who's an architect too can open both.
    await db.query(
      "INSERT INTO person_roles VALUES ('p-chief', 'health-assist', 'named_architect')",
    );
    await add("decision.edit", { decision: draft.record.id, design: draft.record.designId });
    expect(await newest(chief)).toEqual({ kind: "decision", id: draft.record.id });
    await add("design.message", { design: designId });
    expect(await newest(chief)).toEqual({ kind: "design", id: designId });
  });

  it("is an exception's newest record once it's been renewed", async () => {
    const live = (await call<ExceptionView[]>("p-alex", "GET", "/exceptions")).body.find(
      (each) => each.state !== "closed",
    );
    const id = live?.id ?? "";
    await add("exception.owner", { exception: id });
    expect(await newest("p-grace")).toEqual({ kind: "exception", id });
    const owner = live?.acceptedBy.id === "p-tom" ? "p-ana" : "p-tom";
    await call("p-alex", "PUT", `/exceptions/${id}/owner`, { person: owner });
    const renewed = await call<{ id: string }>("p-alex", "POST", `/exceptions/${id}/extend`, {
      reason: "It slipped.",
    });
    expect(renewed.status).toBe(201);
    await add("exception.ask-fix", { exception: id });
    expect(await newest("p-grace")).toEqual({ kind: "exception", id: renewed.body.id });
  });
});

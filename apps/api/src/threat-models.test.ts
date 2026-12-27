// A full threat model of one design, from start to finish through the API with stand-in agents
// (#114): asked for, written, shown, downloaded, locked with the decision, and kept.
import { threatModeller } from "@arch-desk/architecture";
import { type Answers, found, THREATS, threatModelFor } from "@arch-desk/architecture/testing";
import type { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { setBudget } from "./budget.ts";
import type { Db } from "./db.ts";
import type { DesignPage } from "./design-view.ts";
import { memoryStore } from "./files.ts";
import type { Loop } from "./loop.ts";
import { retention, runDaily } from "./retention.ts";
import { pglite, TEST_VAULT, testPg } from "./testing.ts";
import { RULE, sampleRules } from "./testing-designs.ts";
import { engine, workApp } from "./testing-work.ts";
import { approvedDesign } from "./go-live-design.ts";
import { threatsOfDesign } from "./threat-models.ts";

const ORG = "financial-group";
const WRITER = threatModeller().ref;
const DESIGN = `# Case summaries

## Summary

Analysts read a short summary of each case.

## Diagram

The zebra queue sends each case to a model.

## Data

Names and payment details go to a model hosted overseas.

## Systems

Case management.
`;
const overseas = found({
  title: "Customer data goes overseas",
  rule: RULE.id,
  where: "Data",
  evidence: { kind: "quoted", quote: "Names and payment details go to a model hosted overseas." },
  level: "high",
  why: "It leaves the home region.",
  fix: "Use a model at home.",
});

let pg: PGlite;
let db: Db;
let app: ReturnType<typeof workApp>;
let loop: Loop | null = null;
let agents: Record<string, Answers>;
beforeEach(async () => {
  pg = await testPg();
  db = pglite(pg, TEST_VAULT);
  app = workApp(db);
  agents = { "security-architect": () => overseas };
  await sampleRules(db, ORG);
});
afterEach(async () => {
  await loop?.close(0);
  loop = null;
  await pg.close();
});

const open = async (person: string, id: string) =>
  (await app.call<DesignPage>(person, "GET", `/designs/${id}`)).body;
const ask = (id: string, person = "p-alex", version = 1) =>
  app.call<{ id: string; status: string; error: string; reason: string }>(
    person,
    "POST",
    `/designs/${id}/threat-model`,
    { version },
  );
const file = (id: string, person = "p-alex", version = 1) =>
  app.call(person, "GET", `/designs/${id}/versions/${String(version)}/threat-model`);
const threats = (id: string) => threatsOfDesign(db, ORG, id, 1);
const audit = async () =>
  (
    await db.query<{ actor_id: string | null; action: string; detail: Record<string, unknown> }>(
      "SELECT actor_id, action, detail FROM audit_log WHERE action LIKE 'threat-model.%' ORDER BY id",
    )
  ).rows;

/** A design whose review is done, with its draft waiting for a signature. */
async function reviewed() {
  const { id } = await app.send("p-tom", DESIGN);
  loop ??= engine(db, () => agents);
  await loop.idle();
  const decision = (await open("p-alex", id)).decision?.id ?? "";
  expect(decision).not.toBe("");
  return { id, decision };
}
async function written(id: string) {
  const asked = await ask(id);
  expect(asked.status).toBe(202);
  await loop?.idle();
  return asked.body.id;
}
const act = (decision: string, path: string, body: object) =>
  app.call("p-alex", "POST", `/decisions/${decision}/${path}`, body);
/** Signs with the high finding accepted, or sends it back. */
async function decide(decision: string, result: "approve" | "send-back" = "approve") {
  if (result === "approve") {
    const endsOn = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);
    const until = { reason: "The move home is booked.", endsOn };
    expect((await act(decision, "findings/F-01/accept", until)).status).toBeLessThan(300);
  }
  return act(decision, "decide", { result, reasons: "It holds." });
}

describe("a threat model of a reviewed design", () => {
  it("is asked for, written, shown, downloaded and handed to the testers", async () => {
    const { id } = await reviewed();
    expect((await open("p-alex", id)).threatModel).toEqual({
      kept: null,
      asked: null,
      ask: { open: true, says: null },
      edit: false,
    });
    expect(await threats(id)).toBeNull();
    expect((await file(id)).status).toBe(404);

    const tm = await written(id);
    expect(tm).toMatch(/^TM-\d{4}$/);
    const { threatModel } = await open("p-alex", id);
    expect(threatModel).toMatchObject({
      asked: null,
      ask: { open: true },
      kept: {
        id: tm,
        writtenBy: WRITER,
        askedBy: "Alex",
        lockedWith: null,
        own: false,
        assets: [{ id: "A1" }],
        boundaries: [{ id: "B1" }],
        flows: [{ id: "D1", boundary: "B1" }],
        threats: [
          {
            id: "T-01",
            level: "high",
            likelihood: "medium",
            impact: "high",
            where: "The edge of the model; Summary step to Model",
            rule: RULE.id,
            owasp: "ASI01, Agent Goal Hijack",
            maestro: "Layer 1, Foundation Models",
            findings: [{ id: "F-01", title: "Customer data goes overseas", status: "open" }],
          },
          { id: "T-02", level: "low", missing: null, owasp: null, maestro: null, findings: [] },
        ],
      },
    });

    // The project team reads it too, and can't ask for one.
    const theirs = await open("p-tom", id);
    expect(theirs.threatModel).toMatchObject({ kept: { id: tm }, ask: null });
    const page = await file(id, "p-tom");
    expect(page.status).toBe(200);
    expect(page.headers.get("Content-Disposition")).toContain(`${tm}-threat-model.html`);
    expect(page.headers.get("X-Threat-Model-SHA256")).toBe(threatModel?.kept?.sha256);
    expect(page.text).toContain("Text in a case changes what the model does");
    expect(page.text).toContain("hasn't been evaluated at this job");

    expect(await threats(id)).toEqual({
      threatModel: tm,
      threats: [
        {
          id: "T-01",
          title: "Text in a case changes what the model does",
          where: "The edge of the model; Summary step to Model",
          level: "high",
          howToTest: expect.stringContaining("made-up text") as string,
          owasp: "ASI01",
          maestro: 1,
        },
        expect.objectContaining({ id: "T-02", level: "low", owasp: null, maestro: null }),
      ],
    });
    // Only this organisation's, and only this version's.
    expect(await threatsOfDesign(db, "another", id, 1)).toBeNull();
    expect(await threatsOfDesign(db, ORG, id, 2)).toBeNull();
  });

  it("is sealed when stored, and the log holds ids and counts only", async () => {
    const { id } = await reviewed();
    const tm = await written(id);
    const { rows } = await pg.query<{ row: string }>(
      `SELECT row_to_json(t)::text AS row FROM threat_models t
       UNION ALL SELECT row_to_json(s)::text FROM job_steps s
       UNION ALL SELECT row_to_json(a)::text FROM audit_log a`,
    );
    const stored = rows.map(({ row }) => row).join("\n");
    expect(stored).toContain("sealed.v1.");
    for (const words of ["zebra queue", "Text in a case", "Most of the risk"]) {
      expect(stored, words).not.toContain(words);
    }
    expect(await audit()).toEqual([
      {
        actor_id: "p-alex",
        action: "threat-model.ask",
        detail: { threatModel: tm, design: id, version: 1 },
      },
      {
        actor_id: null,
        action: "threat-model.write",
        detail: {
          ...{ threatModel: tm, design: id, version: 1, agent: WRITER, threats: 2 },
          sha256: expect.stringMatching(/^[0-9a-f]{64}$/) as string,
        },
      },
    ]);
  });
});

describe("asking for one", () => {
  it("is for a reviewer, on a design that's there, once its review is done", async () => {
    const { id } = await app.send("p-tom", DESIGN);
    expect(await ask(id)).toMatchObject({ status: 409, body: { reason: "not-ready" } });
    expect((await ask(id, "p-tom")).status).toBe(403);
    expect((await ask("D-9999")).status).toBe(404);
    expect((await ask(id, "p-alex", 7)).status).toBe(404);
  });

  it("says another team's isn't there", async () => {
    const { id } = await reviewed();
    await written(id);
    await db.query(
      `INSERT INTO project_teams (id, org_id, name) VALUES ('rooms', '${ORG}', 'Rooms')`,
    );
    await db.query(
      "INSERT INTO people (id, name, email) VALUES ('p-ana', 'Ana Silva', 'ana@example.org')",
    );
    await db.query(`INSERT INTO person_roles VALUES ('p-ana', '${ORG}', 'project_team')`);
    await db.query("INSERT INTO project_team_members VALUES ('rooms', 'p-ana')");
    expect((await file(id, "p-tom")).status).toBe(200);
    expect(await file(id, "p-ana")).toMatchObject({
      status: 404,
      body: { error: "There's no threat model here." },
    });
  });

  it("says why it's closed: no engine, one on its way, or no money left", async () => {
    const { id } = await reviewed();
    await loop?.close();
    loop = null;
    await db.query("DELETE FROM engine_status");
    expect(await ask(id)).toMatchObject({ status: 503, body: { reason: "no-engine" } });
    expect((await open("p-alex", id)).threatModel?.ask).toMatchObject({
      open: false,
      says: expect.stringContaining("aren't running") as string,
    });

    let letGo = () => {};
    const held = new Promise<void>((resolve) => (letGo = resolve));
    agents[THREATS] = async (given) => {
      await held;
      return threatModelFor(given);
    };
    loop = engine(db, () => agents);
    await expect.poll(async () => (await ask(id)).status).toBe(202);
    await expect
      .poll(async () => (await open("p-alex", id)).threatModel?.asked?.status)
      .toBe("running");
    const again = await ask(id);
    expect(again.status).toBe(409);
    expect(again.body.error).toContain("already writing one");
    letGo();
    await loop.idle();

    await setBudget(db, ORG, 5, "p-jordan");
    await db.query(
      `INSERT INTO model_usage (org_id, kind, ref, model, input_tokens, output_tokens, cost_usd)
       VALUES ($1, 'threat-model', 'x', 'a-model', 1, 1, 6)`,
      [ORG],
    );
    const { ask: after } = (await open("p-alex", id)).threatModel ?? {};
    expect(after).toMatchObject({ open: false });
    expect(after?.says).toContain("AI budget is used up");
    expect((await ask(id)).status).toBe(409);
  });

  it("can be done again before the decision, and the newest counts", async () => {
    const { id } = await reviewed();
    const first = await written(id);
    const second = await written(id);
    expect(second).not.toBe(first);
    expect((await threats(id))?.threatModel).toBe(second);
    const { rows } = await db.query("SELECT id FROM threat_models WHERE status = 'done'");
    expect(rows).toHaveLength(2);
  });

  it("says so when the agent can't finish, and works the next time", async () => {
    const { id } = await reviewed();
    agents[THREATS] = (given) => {
      const answer = threatModelFor(given);
      const [first] = answer.assets;
      return { ...answer, assets: first && [{ ...first, quote: "Words that aren't there." }] };
    };
    const failed = await written(id);
    expect((await open("p-alex", id)).threatModel).toMatchObject({
      kept: null,
      asked: {
        id: failed,
        status: "failed",
        problem: "The security reviewer couldn't finish it. Ask again.",
      },
      ask: { open: true },
    });
    expect(await threats(id)).toBeNull();
    agents[THREATS] = threatModelFor;
    const good = await written(id);
    expect((await open("p-alex", id)).threatModel).toMatchObject({
      kept: { id: good },
      asked: null,
    });
  });
});

describe("the decision", () => {
  it("locks it, puts it in the evidence pack, and nothing can change it after", async () => {
    const { id, decision } = await reviewed();
    const tm = await written(id);
    expect((await decide(decision)).status).toBe(200);

    const { threatModel } = await open("p-alex", id);
    expect(threatModel).toMatchObject({
      kept: { id: tm, lockedWith: decision, own: false },
      ask: {
        open: false,
        says: `${tm} was locked with ${decision}, so it can't be written again.`,
      },
    });
    expect(await ask(id)).toMatchObject({ status: 409, body: { reason: "decided" } });
    // AI testing tests for the threats that were signed.
    const tested = await approvedDesign(db, ORG, decision);
    expect(tested?.threatModel?.threats.map((each) => each.id)).toEqual(["T-01", "T-02"]);
    const pack = await app.call("p-sam", "GET", `/decisions/${decision}/pack`);
    expect(pack.text).toContain("Text in a case changes what the model does");
    expect(pack.text).toContain(threatModel?.kept?.sha256 ?? "none");
    // An admin opens neither. Whoever reads decisions gets the same one from either.
    expect((await file(id, "p-jordan")).status).toBe(403);
    const kept = await app.call("p-sam", "GET", `/decisions/${decision}/threat-model`);
    expect(kept.text).toBe((await file(id)).text);
    const trail = await app.call("p-sam", "GET", `/decisions/${decision}/trail`);
    expect(trail.body).toMatchObject({ threatModel: { id: tm, threats: 2, own: false } });
    const { rows } = await db.query("SELECT ref FROM decision_agents WHERE decision_id = $1", [
      decision,
    ]);
    expect(rows).toContainEqual({ ref: WRITER });

    for (const change of [
      "UPDATE threat_models SET body = 'x'",
      "UPDATE threat_models SET decision_id = NULL",
      "UPDATE threat_models SET status = 'failed'",
      "DELETE FROM threat_models",
      "TRUNCATE threat_models",
    ]) {
      await expect(db.query(change), change).rejects.toThrow(/never change/);
    }
  });

  it("locks it when the design is sent back too", async () => {
    const { id, decision } = await reviewed();
    const tm = await written(id);
    expect((await decide(decision, "send-back")).status).toBe(200);
    expect((await open("p-alex", id)).threatModel?.kept).toMatchObject({
      id: tm,
      lockedWith: decision,
    });
  });

  it("stops one still being written to take its place", async () => {
    const { id, decision } = await reviewed();
    const tm = await written(id);
    let letGo = () => {};
    const held = new Promise<void>((resolve) => (letGo = resolve));
    agents[THREATS] = async (given) => {
      await held;
      return threatModelFor(given);
    };
    const late = (await ask(id)).body.id;
    expect((await decide(decision)).status).toBe(200);
    letGo();
    await loop?.idle();
    const { rows } = await db.query(
      "SELECT id, status, decision_id FROM threat_models ORDER BY id",
    );
    expect(rows).toEqual([
      { id: tm, status: "done", decision_id: decision },
      { id: late, status: "failed", decision_id: null },
    ]);
  });

  it("leaves one asked for afterwards as a record of its own, and there's only ever one", async () => {
    const { id, decision } = await reviewed();
    expect((await decide(decision)).status).toBe(200);
    const pack = await app.call("p-sam", "GET", `/decisions/${decision}/pack`);
    expect(pack.text).toContain("Nobody asked for one before the decision.");

    const tm = await written(id);
    expect((await open("p-alex", id)).threatModel).toMatchObject({
      kept: { id: tm, lockedWith: null, own: true },
      ask: { open: false },
    });
    expect(await ask(id)).toMatchObject({ status: 409, body: { reason: "decided" } });
    const page = await app.call("p-sam", "GET", `/decisions/${decision}/threat-model`);
    expect(page.text).toContain(`Written after decision ${decision}.`);
    // The signed pack is as it was.
    expect((await app.call("p-sam", "GET", `/decisions/${decision}/pack`)).text).toBe(pack.text);
    await expect(db.query("UPDATE threat_models SET html = 'x'")).rejects.toThrow(/never change/);
  });
});

it("stays when a design's own words are deleted, and the agent's saved steps go", async () => {
  const { id, decision } = await reviewed();
  const tm = await written(id);
  await decide(decision);
  const before = (await file(id)).text;
  await retention(db).set(ORG, 30, "p-jordan");
  for (const table of ["design_versions", "decision_records"]) {
    await db.exec(`ALTER TABLE ${table} DISABLE TRIGGER USER`);
  }
  await db.query("UPDATE design_versions SET submitted_at = submitted_at - interval '40 days'");
  await db.query("UPDATE decision_records SET decided_at = decided_at - interval '40 days'");
  for (const table of ["design_versions", "decision_records"]) {
    await db.exec(`ALTER TABLE ${table} ENABLE TRIGGER USER`);
  }
  await db.query("UPDATE daily_jobs SET ran_on = NULL");
  expect(await runDaily(db, memoryStore())).toBe(1);
  expect((await db.query("SELECT * FROM job_steps")).rows).toEqual([]);
  expect((await file(id)).text).toBe(before);
  expect((await threats(id))?.threatModel).toBe(tm);
});

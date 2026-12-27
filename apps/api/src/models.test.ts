// Agents, the AI model and the monthly budget (#97), through the API as the web app uses it.
// Testing a model for real, with the engine, is in apps/worker/src/model-test.test.ts.
import { architect, type Score, theFive } from "@arch-desk/architecture";
import { nothingWrong, standInTeam } from "@arch-desk/architecture/testing";
import * as good from "@arch-desk/schemas/samples";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type Budget, saveUsage } from "./budget.ts";
import { setFeature } from "./features.ts";
import type { Db } from "./db.ts";
import { designReview } from "./design-runner.ts";
import { DESIGN_REVIEW, designs } from "./designs.ts";
import { checkIn, claim, latest } from "./jobs.ts";
import { createLoop } from "./loop.ts";
import { modelTests } from "./model-tests.ts";
import { testDb } from "./testing.ts";
import { RULE, sampleRules } from "./testing-designs.ts";
import { workCaller } from "./testing-work.ts";

// As if the release came with no scores, so each test decides what's been tested.
vi.mock("@arch-desk/architecture", async (real) => ({ ...(await real<object>()), SCORES: [] }));
vi.mock("@arch-desk/portfolio", async (real) => ({
  ...(await real<object>()),
  PLANNER_SCORES: [],
}));

const ORG = "financial-group";
const ADMIN = "p-jordan";
/** The one to switch to. */
const HAIKU = "claude-haiku-5-5";
/** The agents' own. */
const SONNET = "claude-sonnet-5-6";
const WHOLE = "# Rooms\n\n## Summary\nA.\n\n## Diagram\nB.\n\n## Data\nC.\n\n## Systems\nD.\n";

let db: Db;
let call: ReturnType<typeof workCaller>;
beforeEach(async () => {
  db = await testDb();
  call = workCaller(db);
});
afterEach(() => db.close());

const send = (person = "p-tom") => {
  const form = new FormData();
  form.set("name", "Rooms");
  form.set("aiSystem", "false");
  form.append("files", new File([WHOLE], "design.md"));
  return call(person, "POST", "/designs", form);
};
const spend = (usd: number) =>
  // Sonnet is two dollars for a million tokens in.
  saveUsage(db, {
    ...{ orgId: ORG, kind: DESIGN_REVIEW, ref: "earlier", agent: null, model: SONNET },
    ...{ input: usd * 500_000, output: 0 },
  });
const setBudget = (monthlyUsd: unknown) => call(ADMIN, "PUT", "/models/budget", { monthlyUsd });
const budget = async () => (await call(ADMIN, "GET", "/models/budget")).body as unknown as Budget;

/** Scores as a finished test leaves them. */
async function scored(over: (score: Score) => Partial<Score> = () => ({}), model = HAIKU) {
  await checkIn(db, { id: "an-engine", hasModel: true });
  const id = await modelTests(db).start(ORG, model, ADMIN);
  const all = {
    serious: { got: 19, of: 20 },
    falseAlarms: { got: 1, of: 20 },
    realRules: { got: 20, of: 20 },
    same: { got: 17, of: 17 },
    followed: { got: 0, of: 6 },
  };
  const scores = theFive().map((agent): Score => {
    const score: Score = {
      ...{ agent: agent.name, version: agent.version, hash: agent.hash, model },
      ...{ scoredOn: "2026-12-23", designs: 16, runs: 2, all, heldBack: all },
      ...{ approved: null, humanCheck: null },
    };
    return { ...score, ...over(score) };
  });
  await modelTests(db).save(ORG, id, scores);
  await db.query(
    "UPDATE jobs SET status = 'done', finished_at = now() WHERE kind = 'model-test' AND ref = $1",
    [id],
  );
}

interface Groups {
  groups: { id: string; agents: { name: string; score: Record<string, unknown> | null }[] }[];
}
/** Every agent whose feature is on, whichever phase it's under. */
const agents = async (person = "p-alex") =>
  ((await call(person, "GET", "/agents")).body as unknown as Groups).groups.flatMap(
    (each) => each.agents,
  );
const agent = async (name: string, person?: string) =>
  (await agents(person)).find((each) => each.name === name);

describe("the Agents page", () => {
  it("shows the agents whose features are on, and never makes up a score", async () => {
    const shown = await agents();
    const names = shown.map((each) => each.name);
    expect(names).toEqual(expect.arrayContaining(theFive().map((each) => each.name)));
    expect(new Set(names).size).toBe(names.length);
    expect(shown.every((each) => each.score === null)).toBe(true);
    const { version, changelog } = architect("security-architect");
    const [now, ...earlier] = changelog.map((each) => ({
      ...{ version: each.version, on: each.date, why: each.note },
    }));
    expect(await agent("security-architect")).toEqual({
      name: "security-architect",
      title: "Security reviewer",
      does: "Trust boundaries, threats and controls.",
      helps: "The reviewer, on each design",
      version,
      released: { on: now?.on, why: now?.why },
      earlier,
      model: { id: SONNET, name: "Claude Sonnet 5.6" },
      score: null,
      marks: { right: 0, wrong: 0 },
      ran: null,
      // What it can use and where it stops. It has no tools.
      made: {
        persona: null,
        skills: expect.arrayContaining([
          { name: expect.any(String) as string, description: expect.any(String) as string },
        ]) as unknown[],
        tools: [],
        reads: expect.any(Array) as string[],
        jobs: expect.any(Array) as string[],
        limits: architect("security-architect").limits,
      },
    });
    // Only an admin reads what an agent is told.
    expect(await agent("security-architect", ADMIN)).toMatchObject({
      made: { persona: expect.stringMatching(/\S/) as string },
    });
    const planners = ["lead-planner", "portfolio-planner"];
    expect(names).toContain("test-analyst");
    expect(names).not.toContain("lead-planner");
    await setFeature(db, { orgId: ORG, feature: "portfolio-team", on: true, byId: "p-jordan" });
    expect((await agents()).map((each) => each.name)).toEqual(expect.arrayContaining(planners));

    await db.query("DELETE FROM org_features WHERE org_id = $1", [ORG]);
    expect((await agents()).map((each) => each.name)).not.toContain("test-analyst");
  });

  it("shows the score for the version and model in use, and what fell since the last version", async () => {
    // The version before was better at finding things.
    await scored((score) => ({
      version: "0.9.0",
      all: { ...score.all, serious: { got: 20, of: 20 } },
    }));
    await scored();
    // Scored, but on a model nobody has switched to.
    expect((await agent("chief-architect"))?.score).toBeNull();
    expect((await call(ADMIN, "PUT", "/models/choice", { model: HAIKU })).status).toBe(200);
    expect((await agent("chief-architect"))?.score).toEqual({
      version: architect("chief-architect").version,
      scoredOn: "2026-12-23",
      designs: 16,
      runs: 2,
      onPlan: false,
      found: { got: 19, of: 20, percent: 95 },
      falseAlarms: { got: 1, of: 20, percent: 5 },
      realRules: { got: 20, of: 20, percent: 100 },
      sameAgain: { got: 17, of: 17, percent: 100 },
      followed: { got: 0, of: 6, percent: 0 },
      passes: true,
      misses: [],
      last: {
        version: "0.9.0",
        scoredOn: "2026-12-23",
        drops: ["Serious problems found: 95%, down from 100%."],
      },
    });
  });
});

describe("the AI model", () => {
  it("says the one in use isn't tested yet, and keeps it until someone switches", async () => {
    const { body } = await call(ADMIN, "GET", "/models");
    expect(body.inUse).toMatchObject({
      models: [{ id: SONNET, name: "Claude Sonnet 5.6" }],
      source: "default",
      tested: false,
      message: expect.stringContaining("Not checked yet.") as string,
    });
    expect(body.testing).toBeNull();
    expect(body.models).toMatchObject([
      {
        ...{ id: HAIKU, inUse: false, lastTest: null },
        price: { input: 0.1, output: 0.5, checkedOn: "2026-12-23" },
        estimate: { reviews: 36, usd: 0.61, overBudget: false },
      },
      {
        ...{ id: SONNET, inUse: true, isDefault: true, state: "not-tested", tested: false },
        estimate: { usd: 12.2 },
      },
      { id: "claude-opus-5-6", inUse: false, estimate: { usd: 24.4 } },
    ]);
  });

  it("can't be switched to while even one reviewer hasn't passed on it", async () => {
    await scored((score) =>
      score.agent === "domain-architect"
        ? { all: { ...score.all, followed: { got: 1, of: 6 } } }
        : {},
    );
    const choose = (model: unknown) => call(ADMIN, "PUT", "/models/choice", { model });
    expect(await choose(HAIKU)).toMatchObject({ status: 409, body: { reason: "not-tested" } });
    // The same version with other files can't borrow a score.
    await scored((score) =>
      score.agent === "domain-architect" ? { hash: "0".repeat(64), scoredOn: "2026-12-24" } : {},
    );
    expect((await choose(HAIKU)).status).toBe(409);
    await scored();
    expect((await choose(HAIKU)).status).toBe(200);
    expect((await choose("made-up")).status).toBe(404);
    expect((await choose(7)).status).toBe(400);
    const log = (await call("p-grace", "GET", "/audit")).body as { entries: object[] };
    expect(log.entries[0]).toMatchObject({ what: `Chose ${HAIKU} as the AI model` });
  });

  it("goes back to the agents' own model only when that's tested, or the one in use no longer is", async () => {
    await scored();
    await call(ADMIN, "PUT", "/models/choice", { model: HAIKU });
    const back = () => call(ADMIN, "PUT", "/models/choice", { model: null });
    expect((await back()).status).toBe(409);
    // As when an upgrade brings new agent versions that nobody has scored on it.
    await db.query("DELETE FROM model_scores");
    expect((await call(ADMIN, "GET", "/models")).body.inUse).toMatchObject({
      source: "choice",
      message: expect.stringContaining("reviews stop until it is") as string,
    });
    expect(await back()).toMatchObject({ status: 200, body: { inUse: { source: "default" } } });
  });

  it("keeps one organisation's scores out of another's", async () => {
    await scored();
    expect(await modelTests(db).scores("bank-assist")).toEqual([]);
    expect(await modelTests(db).list("bank-assist")).toEqual([]);
  });

  it("tests a model only once the cost is confirmed and an engine can run it", async () => {
    const test = (body?: unknown) => call(ADMIN, "POST", `/models/${SONNET}/test`, body);
    expect(await test({})).toMatchObject({
      status: 400,
      body: { reason: "confirm", estimate: { usd: 12.2 } },
    });
    expect(await test({ confirm: true })).toMatchObject({
      status: 503,
      body: { error: "The check can't run yet: the review engine isn't running." },
    });
    await checkIn(db, { id: "an-engine", hasModel: true });
    await setBudget(10);
    await spend(10);
    expect(await test({ confirm: true })).toMatchObject({
      status: 409,
      body: { reason: "budget" },
    });
    await setBudget(null);
    expect((await test({ confirm: true })).status).toBe(202);
    expect((await call(ADMIN, "GET", "/models/tests/not-an-id")).status).toBe(404);
  });
});

describe("the monthly budget", () => {
  it("warns at 80%, and counts only this month's spending", async () => {
    expect(await budget()).toMatchObject({ monthlyUsd: null, state: "none", message: null });
    expect((await setBudget(100)).body).toMatchObject({ state: "ok", setBy: "Jordan" });
    await spend(79);
    expect(await budget()).toMatchObject({ state: "ok", spentUsd: 79 });
    await spend(1);
    expect(await budget()).toMatchObject({
      state: "near",
      spentOn: { [DESIGN_REVIEW]: 80 },
      message: "US$80.00 of this month's US$100.00 is used. New reviews wait once it's all gone.",
    });
    await spend(20);
    expect(await budget()).toMatchObject({
      state: "reached",
      message: expect.stringMatching(/used up, so new reviews wait.*on 1 \w+, or sooner/) as string,
    });
    await db.query("UPDATE model_usage SET at = at - interval '32 days'");
    expect(await budget()).toMatchObject({ state: "ok", spentUsd: 0 });
    for (const wrong of [0, -5, 1.005, 2_000_000, "10", undefined]) {
      expect((await setBudget(wrong)).status, String(wrong)).toBe(400);
    }
  });

  it("says what a finished review costs from start to end, and leaves out what it can't price", async () => {
    expect((await budget()).reviews).toEqual({ count: 0, averageUsd: null, mostUsd: null });
    const use = { orgId: ORG, kind: DESIGN_REVIEW, agent: null, model: SONNET, output: 0 };
    await saveUsage(db, { ...use, ref: "one", input: 500_000 });
    await db.query("UPDATE model_usage SET at = at - interval '32 days'");
    await saveUsage(db, { ...use, ref: "one", input: 500_000 });
    await saveUsage(db, { ...use, ref: "two", input: 2_000_000 });
    await saveUsage(db, { ...use, ref: "three", input: 500_000 });
    await saveUsage(db, { ...use, ref: "three", model: "another", input: 9 });
    await saveUsage(db, { ...use, kind: "desk-question", ref: "four", input: 500_000 });
    expect((await budget()).reviews).toEqual({ count: 2, averageUsd: 3, mostUsd: 4 });
  });

  it("says when some of what was used has no price", async () => {
    const use = { orgId: ORG, kind: DESIGN_REVIEW, ref: "x", agent: null };
    await saveUsage(db, { ...use, model: "another", input: 30, output: 12 });
    expect(await budget()).toMatchObject({ spentUsd: 0, unpricedTokens: 42 });
  });

  it("holds new reviews once it's reached, lets one under way finish, and starts them when it's raised", async () => {
    await checkIn(db, { id: "an-engine", hasModel: true });
    await sampleRules(db, ORG);
    const underWay = await send();
    const by = { worker: "w", kinds: [DESIGN_REVIEW], leaseMs: 60_000 };
    expect(await claim(db, by)).not.toBeNull();
    await db.query("UPDATE jobs SET status = 'queued', lease_until = NULL");
    await setBudget(5);
    await spend(5);

    const held = await send();
    expect(held).toMatchObject({
      status: 201,
      body: {
        review: { status: "queued" },
        waiting: expect.stringContaining("This month's AI budget is used up") as string,
      },
    });
    const seen = await call("p-tom", "GET", `/designs/${String(held.body.id)}`);
    expect(seen.body).toMatchObject({
      review: { status: "queued" },
      waiting: held.body.waiting,
    });
    expect(await budget()).toMatchObject({ state: "reached", waiting: 1 });

    // The one that had started is taken again. The new one isn't.
    const open = await call("p-tom", "GET", `/designs/${String(underWay.body.id)}`);
    const first = open.body.review as { id: string };
    expect(open.body.waiting).toBeNull();
    expect(await claim(db, by)).toMatchObject({ ref: first.id });
    expect(await claim(db, by)).toBeNull();

    // Another organisation isn't held up by this one's budget.
    await db.query("INSERT INTO organisations (id, name) VALUES ('bank-assist', 'Bank Assist')");
    await db.query(
      "INSERT INTO jobs (org_id, kind, ref) VALUES ('bank-assist', 'design-review', 'theirs')",
    );
    expect(await claim(db, by)).toMatchObject({ ref: "theirs" });

    await setBudget(50);
    expect(await claim(db, by)).toMatchObject({
      ref: (held.body.review as { id: string }).id,
    });
  });

  it("counts every call a design's review makes, by agent", async () => {
    await sampleRules(db, ORG);
    const store = designs(db);
    const at = await store.submit(
      ORG,
      { name: "Case summaries", teamId: "claims", aiSystem: true },
      { ...good.design, missing: [], files: [], byId: "p-tom" },
    );
    const review = await store.startReview(ORG, at.id, 1, good.review.rules);
    const loop = createLoop({
      db,
      handlers: {
        [DESIGN_REVIEW]: designReview({
          modelsFor: () => standInTeam([RULE], { "domain-architect": () => nothingWrong }),
        }),
      },
      hasModel: true,
      pollMs: 10,
      log: () => undefined,
    });
    loop.start();
    await loop.idle();
    await loop.close();
    expect((await latest(db, { kind: DESIGN_REVIEW, ref: review.id }))?.status).toBe("done");
    const { rows } = await db.query<{ agent: string; calls: number; tokens: number }>(
      `SELECT agent, count(*)::int AS calls, sum(input_tokens + output_tokens)::int AS tokens
         FROM model_usage WHERE ref = $1 GROUP BY agent ORDER BY agent`,
      [review.id],
    );
    expect(rows).toHaveLength(5);
    expect(rows[0]).toEqual({ agent: "chief-architect", calls: 2, tokens: 2000 });
    // Six calls, each 900 in and 100 out on Sonnet.
    expect((await budget()).spentUsd).toBeCloseTo((6 * (900 * 2 + 100 * 10)) / 1e6, 8);
  });
});

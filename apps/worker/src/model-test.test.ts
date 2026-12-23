// Testing a model from the app (#97), from the administrator's request to the switch. The real
// routes, queue and scoring, with stand-ins for the model.
import type { Db } from "@arch-desk/api/db";
import { checkIn } from "@arch-desk/api/jobs";
import { createLoop, type Loop } from "@arch-desk/api/loop";
import { modelTests, MODEL_TEST, TYPICAL_TEST } from "@arch-desk/api/model-tests";
import { testDb } from "@arch-desk/api/testing";
import { workCaller } from "@arch-desk/api/testing-work";
import {
  type Answers,
  answering,
  handedIn,
  joinByRule,
  nothingWrong,
  planFor,
  ruleIds,
} from "@arch-desk/architecture/testing";
import { FINAL_RUNS, loadDesigns, loadEvalRules, reviewsIn } from "@arch-desk/evals";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { modelTest } from "./model-test.ts";

// As if the release came with no scores, so each test decides what's been tested.
vi.mock("@arch-desk/architecture", async (real) => ({ ...(await real<object>()), SCORES: [] }));

const ORG = "health-assist";
const ADMIN = "p-jordan";
const SONNET = "claude-sonnet-5-6";
const { rules } = await loadEvalRules();
const pick = (...slugs: string[]) => loadDesigns().filter((each) => slugs.includes(each.slug));
/** Nothing is wrong with this one, so a team that finds nothing passes on it. */
const CLEAN = pick("room-booking");
/** This one has serious problems, so the same team fails on it. */
const PLANTED = pick("contractor-portal");

const quiet: Answers = (given) => {
  const task = given.part("task");
  if (!task) return handedIn(nothingWrong, ruleIds(given));
  return task.startsWith("Plan") ? planFor(rules) : joinByRule(given);
};

let db: Db;
let call: ReturnType<typeof workCaller>;
const loops: Loop[] = [];
beforeEach(async () => {
  db = await testDb();
  call = workCaller(db);
  await checkIn(db, { id: "an-engine", hasModel: true });
});
afterEach(async () => {
  await Promise.all(loops.splice(0).map((loop) => loop.close(0)));
  await db.close();
});

function engine(designs = CLEAN, answers = quiet, leaseMs?: number) {
  const loop = createLoop({
    db,
    handlers: {
      [MODEL_TEST]: modelTest({ designs, atOnce: 1, reach: (id) => answering(answers, id) }),
    },
    hasModel: true,
    pollMs: 10,
    leaseMs,
    log: () => undefined,
  });
  loops.push(loop);
  loop.start();
  return loop;
}
const start = (model = SONNET) => call(ADMIN, "POST", `/models/${model}/test`, { confirm: true });
const switchTo = (model: string | null) => call(ADMIN, "PUT", "/models/choice", { model });
const sonnet = async () => {
  const { models } = (await call(ADMIN, "GET", "/models")).body as {
    models: { id: string; state: string; inUse: boolean; agents: { score: unknown }[] }[];
  };
  const found = models.find((each) => each.id === SONNET);
  if (!found) throw new Error("Not on the list");
  return found;
};

describe("switching to a model", () => {
  it("is refused until every architect has passed on it, and works after a passing test", async () => {
    expect(await switchTo(SONNET)).toMatchObject({ status: 409, body: { reason: "not-tested" } });
    expect(await sonnet()).toMatchObject({ state: "not-tested", inUse: false });
    expect((await sonnet()).agents.every((each) => each.score === null)).toBe(true);

    const asked = await start();
    expect(asked).toMatchObject({ status: 202, body: { status: "queued", model: SONNET } });
    await engine().idle();
    const test = await call(ADMIN, "GET", `/models/tests/${String(asked.body.id)}`);
    // Two reviews of six steps, at 900 tokens in and 100 out for each.
    expect(test.body).toMatchObject({
      status: "done",
      done: 2,
      total: 2,
      tokens: { input: 10_800, output: 1200 },
      problem: null,
    });
    expect(test.body.costUsd).toBeCloseTo((10_800 * 2 + 1200 * 10) / 1e6, 8);

    expect(await sonnet()).toMatchObject({ state: "tested" });
    const switched = await switchTo(SONNET);
    expect(switched).toMatchObject({
      status: 200,
      body: { inUse: { source: "choice", models: [{ id: SONNET }], tested: true, message: null } },
    });
    const { teams } = (await call(ADMIN, "GET", "/agents")).body as {
      teams: { agents: unknown[] }[];
    };
    expect(teams[0]?.agents).toHaveLength(5);
    expect(teams[0]?.agents[0]).toMatchObject({
      model: { id: SONNET },
      score: { passes: true, designs: 1, runs: 2, sameAgain: { got: 1, of: 1, percent: 100 } },
    });
    // The model the agents came with was never tested, so there's no way back to it yet.
    expect(await switchTo(null)).toMatchObject({ status: 409, body: { reason: "not-tested" } });
    expect(await start()).toMatchObject({ status: 409, body: { reason: "tested" } });
  });

  it("is still refused when a test finishes below a pass mark", async () => {
    await start();
    await engine(PLANTED).idle();
    const after = await sonnet();
    expect(after.state).toBe("missed");
    expect(after.agents).toContainEqual(
      expect.objectContaining({ score: expect.objectContaining({ passes: false }) as unknown }),
    );
    expect(JSON.stringify(after.agents)).toContain("Serious problems found: 0%");
    expect((await switchTo(SONNET)).status).toBe(409);
  });
});

describe("a test of a model", () => {
  it("runs one at a time, stops when asked, and carries on without paying twice", async () => {
    const first = await start();
    const id = String(first.body.id);
    expect(await start("claude-opus-5-6")).toMatchObject({
      status: 409,
      body: { reason: "busy" },
    });
    let calls = 0;
    const stuck: Answers = (given, call) =>
      ++calls === 3 ? new Promise(() => {}) : quiet(given, call);
    // One review at a time, so the third call is the second architect of the first review.
    engine(CLEAN, stuck, 150);
    await vi.waitFor(async () => {
      const { rows } = await db.query("SELECT step FROM job_steps");
      expect(rows.length).toBe(4);
    });
    const stopped = await call(ADMIN, "POST", `/models/tests/${id}/stop`);
    expect(stopped).toMatchObject({ status: 200, body: { status: "stopped" } });
    expect((await call(ADMIN, "POST", `/models/tests/${id}/stop`)).status).toBe(409);
    await Promise.all(loops.splice(0).map((loop) => loop.close()));
    expect(await modelTests(db).scores(ORG)).toEqual([]);

    const again = await start();
    expect(again).toMatchObject({ status: 202, body: { id, status: "queued" } });
    let more = 0;
    await engine(CLEAN, (given, call) => (more++, quiet(given, call))).idle();
    // Twelve steps in all, and four were kept.
    expect(more).toBe(8);
    expect(await modelTests(db).get(ORG, id)).toMatchObject({ status: "done", done: 2 });
    expect(await modelTests(db).scores(ORG)).toHaveLength(5);
  });

  it("gives no score when a review doesn't finish, and says why without naming a design", async () => {
    const asked = await start();
    await engine(CLEAN, () => {
      throw new Error("The key was refused.");
    }).idle();
    const test = await modelTests(db).get(ORG, String(asked.body.id));
    expect(test).toMatchObject({ status: "failed", done: 0, total: 2 });
    expect(test?.problem).toMatch(/^2 of 2 reviews didn't finish, so there's no score\./);
    expect(test?.problem).toContain("The key was refused.");
    expect(test?.problem).not.toContain("room-booking");
    expect(await modelTests(db).scores(ORG)).toEqual([]);
  });

  it("estimates the number of reviews it really runs", () => {
    expect(TYPICAL_TEST.reviews).toBe(reviewsIn(loadDesigns({ heldBack: "include" }), FINAL_RUNS));
  });
});

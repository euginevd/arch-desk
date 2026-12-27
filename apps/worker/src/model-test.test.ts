// Testing a model from the app (#97), from the admin's request to the switch. The real
// routes, queue and scoring, with stand-ins for the model.
import type { Db } from "@arch-desk/api/db";
import { checkIn } from "@arch-desk/api/jobs";
import { createLoop, type Loop } from "@arch-desk/api/loop";
import { modelTests, MODEL_TEST, TYPICAL_TEST } from "@arch-desk/api/model-tests";
import { testDb } from "@arch-desk/api/testing";
import { workApp, workCaller } from "@arch-desk/api/testing-work";
import {
  type Answers,
  answering,
  handedIn,
  joinByRule,
  nothingWrong,
  planFor,
  ruleIds,
} from "@arch-desk/architecture/testing";
import { FINAL_RUNS, loadDesigns, loadEvalRules, PlanStopped, reviewsIn } from "@arch-desk/evals";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { modelTest } from "./model-test.ts";

// As if the release came with no scores, so each test decides what's been tested.
vi.mock("@arch-desk/architecture", async (real) => ({ ...(await real<object>()), SCORES: [] }));

const ORG = "financial-group";
const ADMIN = "p-jordan";
/** The one to switch to. The agents come on Sonnet. */
const HAIKU = "claude-haiku-5-5";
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
const start = (model = HAIKU) => call(ADMIN, "POST", `/models/${model}/test`, { confirm: true });
const switchTo = (model: string | null) => call(ADMIN, "PUT", "/models/choice", { model });
const haiku = async () => {
  const { models } = (await call(ADMIN, "GET", "/models")).body as {
    models: { id: string; state: string; inUse: boolean; agents: { score: unknown }[] }[];
  };
  const found = models.find((each) => each.id === HAIKU);
  if (!found) throw new Error("Not on the list");
  return found;
};

describe("switching to a model", () => {
  it("is refused until every reviewer has passed on it, and works after a passing test", async () => {
    expect(await switchTo(HAIKU)).toMatchObject({ status: 409, body: { reason: "not-tested" } });
    expect(await haiku()).toMatchObject({ state: "not-tested", inUse: false });
    expect((await haiku()).agents.every((each) => each.score === null)).toBe(true);

    const asked = await start();
    expect(asked).toMatchObject({ status: 202, body: { status: "queued", model: HAIKU } });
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
    expect(test.body.costUsd).toBeCloseTo((10_800 * 0.1 + 1200 * 0.5) / 1e6, 8);

    expect(await haiku()).toMatchObject({ state: "tested" });
    const switched = await switchTo(HAIKU);
    expect(switched).toMatchObject({
      status: 200,
      body: { inUse: { source: "choice", models: [{ id: HAIKU }], tested: true, message: null } },
    });
    const { groups } = (await call(ADMIN, "GET", "/agents")).body as {
      groups: { agents: { name: string }[] }[];
    };
    const shown = groups.flatMap((each) => each.agents);
    expect(shown.find((each) => each.name === "chief-architect")).toMatchObject({
      model: { id: HAIKU },
      score: { passes: true, designs: 1, runs: 2, sameAgain: { got: 1, of: 1, percent: 100 } },
    });
    // The model the agents came with was never tested, so there's no way back to it yet.
    expect(await switchTo(null)).toMatchObject({ status: 409, body: { reason: "not-tested" } });
    expect(await start()).toMatchObject({ status: 409, body: { reason: "tested" } });
  });

  it("is still refused when a test finishes below a pass mark", async () => {
    await start();
    await engine(PLANTED).idle();
    const after = await haiku();
    expect(after.state).toBe("missed");
    expect(after.agents).toContainEqual(
      expect.objectContaining({ score: expect.objectContaining({ passes: false }) as unknown }),
    );
    expect(JSON.stringify(after.agents)).toContain("Serious problems found: 0%");
    expect((await switchTo(HAIKU)).status).toBe(409);
  });
});

describe("a test on the owner's Claude plan", () => {
  const DEMO = { DEMO: "true", PRACTICE_ANSWERS: "true", PLAN_READY: "true" };
  /** An engine that has both, and says which one was reached. */
  function both(plan: NonNullable<Parameters<typeof modelTest>[0]["plan"]>) {
    const reach = vi.fn((id: string) => answering(quiet, id));
    const loop = createLoop({
      db,
      handlers: { [MODEL_TEST]: modelTest({ designs: CLEAN, atOnce: 1, reach, plan }) },
      hasModel: true,
      pollMs: 10,
      log: () => undefined,
    });
    loops.push(loop);
    loop.start();
    return { loop, reach };
  }

  it("runs only once an admin turns it on, spends none of the budget, and says so on the score", async () => {
    const { call } = workApp(db, null, "", DEMO);
    const ask = () => call(ADMIN, "POST", `/models/${HAIKU}/test`, { confirm: true });
    expect(await ask()).toMatchObject({ status: 409, body: { reason: "practice" } });
    expect(
      (await call("p-alex", "PUT", "/settings/features/tests-on-plan", { on: true })).status,
    ).toBe(403);
    expect(
      await call(ADMIN, "PUT", "/settings/features/tests-on-plan", { on: true }),
    ).toMatchObject({
      status: 200,
    });
    const { body } = await ask();
    const { loop, reach } = both((id) => answering(quiet, id));
    await loop.idle();
    expect((await call(ADMIN, "GET", `/models/tests/${String(body.id)}`)).body).toMatchObject({
      status: "done",
      costUsd: 0,
    });
    expect(reach).not.toHaveBeenCalled();
    expect((await haiku()).agents[0]?.score).toMatchObject({ onPlan: true });
  });

  it("stops at the plan's limit, says why, and never turns to the API key", async () => {
    const { call } = workApp(db, null, "", DEMO);
    await call(ADMIN, "PUT", "/settings/features/tests-on-plan", { on: true });
    const { body } = await call(ADMIN, "POST", `/models/${HAIKU}/test`, { confirm: true });
    const { loop, reach } = both((id, onStopped) =>
      answering(() => {
        const why = new PlanStopped("Your Claude plan's limit is reached.");
        onStopped(why);
        throw why;
      }, id),
    );
    await loop.idle();
    expect((await call(ADMIN, "GET", `/models/tests/${String(body.id)}`)).body).toMatchObject({
      status: "failed",
      problem: expect.stringContaining("limit is reached. What finished is kept") as string,
    });
    expect(reach).not.toHaveBeenCalled();
  });

  it("isn't there in a real install", async () => {
    const flip = call("p-jordan", "PUT", "/settings/features/tests-on-plan", { on: true });
    expect((await flip).status).toBe(404);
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

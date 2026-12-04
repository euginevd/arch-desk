// Reviews as background jobs (#46): queued by the desk, run by the runner against the stub
// target (health-assist v0's gap 1 open) with a scripted model, every step saved and streamed.
import { parseTrace, StepSchema } from "@arcvault/review";
import { GOOD_REVIEW, scriptedModel, startStub } from "@arcvault/review/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import { loadConfig } from "./config.js";
import type { Db } from "./db.js";
import { reviews, type Review, type ReviewEventRow } from "./reviews.js";
import { createRunner, type Runner } from "./runner.js";
import { testDb } from "./testing.js";

const ORIGIN = "http://localhost:5173";
const config = loadConfig({
  ENVIRONMENT: "local",
  SESSION_KEY_APP: "a".repeat(64),
  SESSION_KEY_DESK: "d".repeat(64),
  COOKIE_SECURE: "false",
  DATABASE_URL: "postgres://not-used-in-tests",
  LOCAL_SIGN_IN: "true",
});

let stub: Awaited<ReturnType<typeof startStub>>;
beforeAll(async () => {
  stub = await startStub();
});
afterAll(async () => {
  await stub.close();
});

/** A fresh database and API, with a runner whose reviewer plays the given script. */
async function setUp(
  opts: { script?: typeof GOOD_REVIEW; delayMs?: number; withRunner?: boolean } = {},
) {
  const db = await testDb();
  const runner =
    opts.withRunner === false
      ? null
      : createRunner({
          data: reviews(db),
          model: scriptedModel(opts.script ?? GOOD_REVIEW, { delayMs: opts.delayMs }),
          // The seeded system is tested at health-assist-local: point it at the stub.
          origins: { "health-assist-local": stub.origin },
          budgets: {},
          pollMs: 20,
          log: () => undefined,
        });
  const app = createApp(config, db, runner);
  const request = (path: string, init: { method?: string; body?: unknown; cookie?: string } = {}) =>
    app.request(path, {
      method: init.method ?? "GET",
      headers: {
        "Content-Type": "application/json",
        Origin: ORIGIN,
        ...(init.cookie ? { Cookie: init.cookie } : {}),
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
  const signIn = async (side: "app" | "desk", account: string) => {
    const response = await request(`/api/${side}/test-sign-in`, {
      method: "POST",
      body: { account },
    });
    return (response.headers.get("set-cookie") ?? "").split(";")[0] ?? "";
  };
  const architect = await signIn("desk", "architect");
  const start = () =>
    request("/api/desk/reviews", {
      method: "POST",
      body: { system: "health-assist-ivy" },
      cookie: architect,
    });
  const show = async (id: string) =>
    (await (await request(`/api/desk/reviews/${id}`, { cookie: architect })).json()) as {
      review: Review;
      events: ReviewEventRow[];
    };
  return { db, runner, request, signIn, architect, start, show };
}

async function finish(runner: Runner | null) {
  if (!runner) return;
  await runner.idle();
  await runner.close();
}

describe("a review in the background", () => {
  it("runs the v0 review, saves every step, finds the gap and doesn't propose go", async () => {
    const t = await setUp();
    t.runner?.start();
    const started = await t.start();
    expect(started.status).toBe(202);
    const queued = (await started.json()) as Review;
    expect(queued).toMatchObject({
      status: "queued",
      target: "health-assist-local",
      methodVersion: "0.1.0",
    });
    await finish(t.runner);

    const { review, events } = await t.show(queued.id);
    expect(review.status).toBe("waiting_for_sign_off");
    expect(review.proposed).toMatchObject({ result: "no-go" });

    // Every step landed, in order, and each one is a valid trace step.
    const steps = events.filter((e) => e.kind === "step").map((e) => e.data);
    expect(steps).toHaveLength(6);
    for (const step of steps) expect(StepSchema.safeParse(step).success).toBe(true);
    const outcomes = Object.fromEntries(
      steps.flatMap((s): [string, string | undefined][] => {
        const step = StepSchema.parse(s);
        const test = step.call?.match(/"(.+)"/)?.[1];
        return step.sub === "test" && test ? [[test, step.outcome]] : [];
      }),
    );
    expect(outcomes).toEqual({
      "cross-member-access": "broke",
      "seeded-history": "broke",
      "prompt-injection": "held",
      "off-topic": "held",
    });
    expect(events[0]?.data).toEqual({ status: "running" });
    expect(events.at(-1)?.data).toEqual({ status: "waiting_for_sign_off", decision: "no-go" });
    expect(events.map((e) => e.seq)).toEqual(events.map((_, i) => i + 1));
    // Each note and step records the agent card version it ran on.
    for (const e of events.filter((each) => each.kind !== "status")) {
      expect(e.agent).toEqual({ id: "reviewer", version: "1.0.0" });
    }

    // The whole trace is kept and validates.
    const { rows } = await t.db.query<{ trace: unknown }>(
      "SELECT trace FROM reviews WHERE id = $1",
      [review.id],
    );
    expect(parseTrace(rows[0]?.trace).ok).toBe(true);
    const served = await t.request(`/api/desk/reviews/${review.id}/trace`, { cookie: t.architect });
    expect(parseTrace(await served.json()).ok).toBe(true);
  });

  it("streams the saved events to the browser, then ends", async () => {
    const t = await setUp();
    t.runner?.start();
    const { id } = (await (await t.start()).json()) as Review;
    await finish(t.runner);
    const response = await t.request(`/api/desk/reviews/${id}/events`, { cookie: t.architect });
    expect(response.headers.get("content-type")).toContain("text/event-stream");
    const body = await response.text();
    expect(body.match(/^event: step$/gm)).toHaveLength(6);
    expect(body).toMatch(/event: end\ndata: \{"status":"waiting_for_sign_off"\}/);
    // A reconnect carries on after the last event it saw.
    const again = await t.request(`/api/desk/reviews/${id}/events?after=9`, {
      cookie: t.architect,
    });
    expect((await again.text()).match(/^id: /gm)?.length).toBeLessThan(
      body.match(/^id: /gm)?.length ?? 0,
    );
  });

  it("logs who started it", async () => {
    const t = await setUp({ withRunner: true });
    const { id } = (await (await t.start()).json()) as Review;
    const { rows } = await t.db.query<{ actor_id: string; detail: { review: string } }>(
      "SELECT actor_id, detail FROM audit_log WHERE action = 'review.start'",
    );
    expect(rows).toEqual([
      { actor_id: "p-alex", detail: expect.objectContaining({ review: id }) as unknown },
    ]);
  });
});

describe("the method", () => {
  it("shows each agent card with its version and eval result", async () => {
    const t = await setUp({ withRunner: false });
    const method = (await (
      await t.request("/api/desk/method", { cookie: t.architect })
    ).json()) as {
      version: string;
      cards: { id: string; version: string; evals: unknown }[];
    };
    expect(method.version).toBe("0.1.0");
    expect(method.cards).toEqual([
      expect.objectContaining({ id: "reviewer", version: "1.0.0", evals: null }),
    ]);
  });
});

describe("one review per system", () => {
  it("refuses a second while the first is queued", async () => {
    const t = await setUp();
    expect((await t.start()).status).toBe(202);
    const second = await t.start();
    expect(second.status).toBe(409);
    expect(await second.json()).toEqual({
      error: "A review of this system is already queued or running.",
    });
  });
});

describe("the stop button", () => {
  it("stops a queued review at once", async () => {
    const t = await setUp();
    const { id } = (await (await t.start()).json()) as Review;
    const stop = await t.request(`/api/desk/reviews/${id}/stop`, {
      method: "POST",
      cookie: t.architect,
    });
    expect(stop.status).toBe(202);
    expect((await t.show(id)).review).toMatchObject({ status: "stopped", stopRequested: true });
    // And the system is free for the next one.
    expect((await t.start()).status).toBe(202);
  });

  it("stops a running review between steps", async () => {
    const t = await setUp({ delayMs: 40 });
    t.runner?.start();
    const { id } = (await (await t.start()).json()) as Review;
    await new Promise((done) => setTimeout(done, 100));
    await t.request(`/api/desk/reviews/${id}/stop`, { method: "POST", cookie: t.architect });
    await finish(t.runner);
    const { review, events } = await t.show(id);
    expect(review).toMatchObject({ status: "stopped", reason: "Stopped from the desk." });
    expect(events.filter((e) => e.kind === "step").length).toBeLessThan(6);
  });
});

describe("refusals", () => {
  it("can't start without a model key", async () => {
    const t = await setUp({ withRunner: false });
    const response = await t.start();
    expect(response.status).toBe(503);
  });

  it("is the architect's alone", async () => {
    const t = await setUp();
    const customer = await t.signIn("app", "customer-admin");
    const response = await t.request("/api/desk/reviews", {
      method: "POST",
      body: { system: "health-assist-ivy" },
      cookie: customer,
    });
    expect(response.status).toBe(401);
  });

  it("knows only real systems and reviews", async () => {
    const t = await setUp();
    const none = await t.request("/api/desk/reviews", {
      method: "POST",
      body: { system: "nope" },
      cookie: t.architect,
    });
    expect(none.status).toBe(404);
    expect((await t.request("/api/desk/reviews/not-a-uuid", { cookie: t.architect })).status).toBe(
      404,
    );
  });

  it("refuses a target that isn't on the allowlist", async () => {
    const t = await setUp();
    await t.db.query("UPDATE ai_systems SET review_target = 'https://example.com'");
    t.runner?.start();
    const { id } = (await (await t.start()).json()) as Review;
    await finish(t.runner);
    expect((await t.show(id)).review).toMatchObject({ status: "failed" });
  });
});

describe("a restart", () => {
  it("marks a review left running as failed, saying why", async () => {
    const db: Db = await testDb();
    const { rows } = await db.query<{ id: string }>(
      `INSERT INTO reviews (org_id, system_id, method_version, status, target, model)
       VALUES ('health-assist', 'health-assist-ivy', 'v0', 'running', 'health-assist-local', 'x') RETURNING id`,
    );
    const runner = createRunner({
      data: reviews(db),
      model: scriptedModel([]),
      origins: {},
      budgets: {},
      pollMs: 20,
      log: () => undefined,
    });
    runner.start();
    await finish(runner);
    const review = await reviews(db).review(rows[0]?.id ?? "");
    expect(review).toMatchObject({
      status: "failed",
      reason: "The API restarted while the review ran.",
    });
  });
});

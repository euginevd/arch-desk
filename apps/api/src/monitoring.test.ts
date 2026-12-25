// What the administrator watches (#105): each alert fires once, closes, and can be handled. Then
// uptime, speed, the metrics and the log.
import { type Answers, nothingWrong, standInTeam } from "@arch-desk/architecture/testing";
import type { Finding } from "@arch-desk/schemas";
import * as good from "@arch-desk/schemas/samples";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { checkAlerts, jumped, moreThanUsual, openAlerts, RULES } from "./alerts.ts";
import { createApp } from "./app.ts";
import { saveUsage, setBudget } from "./budget.ts";
import { loadConfig } from "./config.ts";
import type { Db } from "./db.ts";
import { designReview } from "./design-runner.ts";
import { DESIGN_REVIEW, designs } from "./designs.ts";
import { feedback } from "./feedback.ts";
import type { Home } from "./home.ts";
import { cancel, checkIn, claim, enqueue, finish, latest } from "./jobs.ts";
import { failureOf, type Log, type LogFields } from "./log.ts";
import { createLoop } from "./loop.ts";
import { administratorHome } from "./running.ts";
import { countFailedSignIns, recordSignInFailure } from "./sign-in-failures.ts";
import { softPasskey, testDb } from "./testing.ts";
import { RULE, sampleRules } from "./testing-designs.ts";
import { workApp } from "./testing-work.ts";
import { beat, uptime } from "./uptime.ts";
import { startWatch } from "./watch.ts";

const ORG = "health-assist";
let db: Db;
let lines: ({ event: string } & LogFields)[];
const log: Log = (event, fields) => void lines.push({ event, ...fields });

beforeEach(async () => {
  db = await testDb();
  lines = [];
  await sampleRules(db, ORG);
});
afterEach(async () => {
  vi.restoreAllMocks();
  await db.close();
});

const check = () => checkAlerts(db, ORG, log);
const open = () => openAlerts(db, ORG);
const opened = () => lines.filter((line) => line.event === "alert-opened");
const closed = () => lines.filter((line) => line.event === "alert-closed");
/** Two servers at once, then again. Whatever is wrong, one alert opens and one line says so. */
async function firesOnce() {
  await Promise.all([check(), check()]);
  await check();
  const alerts = await open();
  expect(alerts).toHaveLength(1);
  expect(opened()).toHaveLength(1);
  if (!alerts[0]) throw new Error("No alert");
  return alerts[0];
}

async function submit(name = "Case summaries") {
  const store = designs(db);
  const at = await store.submit(
    ORG,
    { name, teamId: "claims", aiSystem: true },
    { ...good.design, missing: [], files: [], byId: "p-tom" },
  );
  return { id: at.id, review: await store.startReview(ORG, at.id, 1, good.review.rules) };
}
/** Runs what's queued with stand-in agents, then stops. */
async function run(
  over: Record<string, Answers> = {},
  limits?: { tokens: number; minutes: number },
) {
  const loop = createLoop({
    db,
    handlers: {
      [DESIGN_REVIEW]: designReview({ modelsFor: () => standInTeam([RULE], over), limits }),
    },
    hasModel: true,
    pollMs: 10,
    log,
  });
  loop.start();
  await loop.idle();
  await loop.close();
}
const down: Answers = () => {
  throw new Error("The model is down.");
};

describe("a review that waits too long to start", () => {
  const wait = (minutes: number) =>
    db.query("UPDATE jobs SET queued_at = now() - $1 * interval '1 minute'", [minutes]);

  it("alerts once past ten minutes, then closes when it starts", async () => {
    await submit();
    await wait(RULES.queueMinutes - 1);
    await check();
    expect(await open()).toEqual([]);

    await wait(14);
    expect(await firesOnce()).toMatchObject({
      kind: "queue",
      title: "Reviews are waiting too long to start",
      detail: "1 review waited more than 10 minutes. The longest is at 14 minutes.",
    });
    await claim(db, { worker: "w", kinds: [DESIGN_REVIEW], leaseMs: 60_000 });
    await check();
    expect(await open()).toEqual([]);
    expect(closed()).toHaveLength(1);
  });

  it("leaves a review that waits for the budget to the spending alert", async () => {
    await submit();
    await wait(60);
    await setBudget(db, ORG, 1, "p-jordan");
    await spend(1);
    expect((await firesOnce()).kind).toBe("budget");
  });
});

describe("a review that fails, or stops at a limit", () => {
  it("alerts with the design's id and trace, and closes once it carries on", async () => {
    const { id } = await submit();
    await run({ "domain-architect": down });
    const alert = await firesOnce();
    expect(alert).toMatchObject({ kind: "review", title: `The review of ${id} failed` });
    const { traceId } = (await designs(db).version(ORG, id))?.design ?? {};
    expect(alert.trace).toBe(traceId);
    expect(opened()[0]).toMatchObject({ design: id, trace: traceId, trouble: "failed" });

    await designs(db).carryOn(ORG, id, "p-alex");
    await check();
    expect(await open()).toEqual([]);
    // Failing again is news again.
    await run({ "domain-architect": down });
    await check();
    expect(await open()).toHaveLength(1);
    expect(opened()).toHaveLength(2);
  });

  it("stops past the review's token limit, says why, and carries on with a fresh allowance", async () => {
    const { id, review } = await submit();
    // Each stand-in's call is 1,000 tokens, so the plan and two of the four fit.
    const after =
      (ms: number): Answers =>
      async () => {
        await new Promise((resolve) => setTimeout(resolve, ms));
        return nothingWrong;
      };
    await run(
      { "solution-architect": after(400), "security-architect": after(800) },
      { tokens: 3500, minutes: 30 },
    );
    const why = "The review used more than its 3,500 tokens, so it stopped.";
    const stopped = await designs(db).review(ORG, review.id);
    expect(stopped).toMatchObject({ status: "stopped", gaps: [why] });
    expect(stopped?.tasks.some((task) => task.status === "running")).toBe(false);
    expect(await latest(db, { kind: DESIGN_REVIEW, ref: review.id })).toMatchObject({
      status: "stopped",
      error: why,
    });
    expect(await firesOnce()).toMatchObject({ title: `The review of ${id} stopped at a limit` });

    await designs(db).carryOn(ORG, id, "p-alex");
    await run({}, { tokens: 3500, minutes: 30 });
    expect((await designs(db).review(ORG, review.id))?.status).toBe("drafted");
    await check();
    expect(await open()).toEqual([]);
  });

  it("stops past the review's time limit", async () => {
    const { review } = await submit();
    const slow: Answers = async () => {
      await new Promise((resolve) => setTimeout(resolve, 5000));
      return nothingWrong;
    };
    await run({ "solution-architect": slow }, { tokens: 1_000_000, minutes: 0.01 });
    expect(await designs(db).review(ORG, review.id)).toMatchObject({
      status: "stopped",
      gaps: ["The review took longer than its 0.01 minutes, so it stopped."],
    });
    expect((await firesOnce()).title).toContain("stopped at a limit");
  });

  it("covers go-live reviews, but not one that a person stopped", async () => {
    const work = async (ref: string, end: Parameters<typeof finish>[2]) => {
      await enqueue(db, { orgId: ORG, kind: "go-live-review", ref });
      const job = await claim(db, { worker: "w", kinds: ["go-live-review"], leaseMs: 60_000 });
      if (!job) throw new Error("Nothing to claim");
      await finish(db, { id: job.id, worker: "w", attempt: job.attempts }, end);
    };
    await work("0a1b2c3d-0000-4000-8000-000000000001", { status: "stopped", error: "Asked to." });
    await enqueue(db, { orgId: ORG, kind: "go-live-review", ref: "cancelled" });
    await cancel(db, { kind: "go-live-review", ref: "cancelled" });
    await check();
    expect(await open()).toEqual([]);
    await work("0a1b2c3d-0000-4000-8000-000000000002", { status: "failed", error: "It broke." });
    expect((await firesOnce()).title).toBe("Go-live review 0a1b2c3d failed");
    // The next phase takes its place.
    await enqueue(db, {
      orgId: ORG,
      kind: "go-live-review",
      ref: "0a1b2c3d-0000-4000-8000-000000000002",
    });
    await check();
    expect(await open()).toEqual([]);
  });
});

describe("an agent that's wrong more than usual", () => {
  it("needs enough marks, enough wrong ones and a clear rise", () => {
    const of = (wrong: number, marks: number, wrongBefore = 0, marksBefore = 0) =>
      moreThanUsual({ wrong, marks, wrongBefore, marksBefore });
    expect(of(1, 1)).toBeNull();
    expect(of(5, 9)).toBeNull();
    expect(of(3, 10, 0, 100)).toBeNull();
    // With no history, usual is the 1 in 5 that the accuracy test allows.
    expect(of(4, 12)).toBeNull();
    expect(of(7, 20)).toBeCloseTo(0.2);
    expect(of(6, 20)).toBeNull();
    // An agent that's usually right alerts sooner, and one that's often wrong later.
    expect(of(4, 20, 1, 20)).toBeCloseTo(0.05);
    expect(of(8, 20, 8, 20)).toBeNull();
    expect(of(11, 20, 8, 20)).toBeCloseTo(0.4);
  });

  it("alerts for that agent alone, and closes when the marks change", async () => {
    const { review } = await submit();
    const { conditions, draftedBy, draftedAt, result, summary, tradeOffs } = good.decision;
    const raised = Array.from({ length: 24 }, (_, i): Finding => {
      const by = i < 12 ? "security-architect" : "domain-architect";
      const reason = good.finding.reasons[0];
      if (!reason) throw new Error("The sample has no reason");
      return {
        ...good.finding,
        id: `F-${String(i + 1).padStart(2, "0")}`,
        raisedBy: [`${by}@1.0.0`],
        reasons: [{ ...reason, agent: `${by}@1.0.0` }],
      };
    });
    await designs(db).draft(review, raised, {
      ...{ conditions, draftedBy, draftedAt, result, summary, tradeOffs },
      openPoints: [],
      agents: ["security-architect@1.0.0"],
      models: ["a-model"],
    });
    const mark = (i: number, right: boolean) =>
      feedback(db).mark(
        ORG,
        { reviewId: review.id, findingId: raised[i]?.id ?? "" },
        { right, note: right ? null : "Not so.", byId: "p-alex" },
      );
    for (let i = 0; i < 24; i++) await mark(i, i >= 5);
    expect(await firesOnce()).toMatchObject({
      kind: "findings",
      title: "The security reviewer is wrong more than usual",
      detail: "Reviewers marked 12 findings of its in 30 days, and 5 were wrong. Usual is 20%.",
    });
    await mark(0, true);
    await mark(1, true);
    await check();
    expect(await open()).toEqual([]);
  });
});

describe("failed sign-ins that jump", () => {
  it("needs ten in an hour, and three times the usual", () => {
    expect(jumped(9, 0)).toBeNull();
    expect(jumped(10, 0)).toBe(0);
    // Five an hour is usual here, so ten isn't a jump and fifteen is.
    expect(jumped(10, 5 * 7 * 24)).toBeNull();
    expect(jumped(15, 5 * 7 * 24)).toBe(5);
  });

  it("counts real passkey sign-ins that fail, alerts once, and closes when they stop", async () => {
    const app = createApp(config(), db);
    const post = async (path: string, body: unknown) =>
      app.request(`/api/work${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: "http://localhost:5173" },
        body: JSON.stringify(body),
      });
    const key = softPasskey("http://localhost:5173");
    for (let i = 0; i < RULES.signIns.least; i++) {
      const start = (await (await post("/passkey/start", {})).json()) as {
        id: string;
        options: { challenge: string; rpId: string };
      };
      const answer = { id: start.id, response: key.get(start.options) };
      expect((await post("/passkey/finish", answer)).status).toBe(401);
      if (i === RULES.signIns.least - 2) {
        await check();
        expect(await open()).toEqual([]);
      }
    }
    expect(await firesOnce()).toMatchObject({
      kind: "sign-ins",
      detail: "10 failed in an hour. Usual is less than 1.",
    });
    await db.query("UPDATE sign_in_failures SET at = at - interval '2 hours'");
    await check();
    expect(await open()).toEqual([]);
  });

  it("counts an organisation's own, and those nobody could place", async () => {
    await db.query("INSERT INTO organisations (id, name) VALUES ('other', 'Other')");
    for (const orgId of [ORG, "other", null]) {
      await recordSignInFailure(db, { orgId, method: "passkey" });
    }
    expect(await countFailedSignIns(db, ORG, new Date(Date.now() - 60_000))).toBe(2);
    expect(await countFailedSignIns(db, ORG, new Date(Date.now() + 60_000))).toBe(0);
  });
});

const spend = (usd: number) =>
  db.query(
    `INSERT INTO model_usage (org_id, kind, ref, model, input_tokens, output_tokens, cost_usd)
     VALUES ($1, 'design-review', 'r', 'a-model', 1, 1, $2)`,
    [ORG, usd],
  );

describe("spending near the budget", () => {
  it("alerts at 80%, again when it's gone, and closes when the budget is raised", async () => {
    await setBudget(db, ORG, 10, "p-jordan");
    await spend(7.9);
    await check();
    expect(await open()).toEqual([]);
    await spend(0.2);
    expect(await firesOnce()).toMatchObject({
      kind: "budget",
      title: "This month's AI budget is nearly used",
      detail: "US$8.10 of US$10.00 is spent. New reviews wait once it's gone.",
    });
    await spend(2);
    await check();
    expect((await open()).map((each) => each.title)).toEqual(["This month's AI budget is used up"]);
    await setBudget(db, ORG, 100, "p-jordan");
    await check();
    expect(await open()).toEqual([]);
    expect(closed()).toHaveLength(2);
  });
});

describe("handling an alert", () => {
  it("takes it off Home for good, is logged, and is only for an administrator", async () => {
    const { call } = workApp(db);
    await setBudget(db, ORG, 1, "p-jordan");
    await spend(0.9);
    const { id } = await firesOnce();
    const home = async () => (await call<Home>("p-jordan", "GET", "/home")).body.administrator;
    expect((await home())?.alerts).toMatchObject([{ id }]);
    expect((await call("p-alex", "POST", `/alerts/${id}/handled`)).status).toBe(403);
    expect((await call("p-jordan", "POST", `/alerts/${id}/handled`)).status).toBe(204);
    expect((await call("p-jordan", "POST", `/alerts/${id}/handled`)).status).toBe(404);
    expect((await call("p-jordan", "POST", "/alerts/nope/handled")).status).toBe(404);
    // The cause is still there, and it stays off.
    await check();
    expect(await home()).toMatchObject({
      alerts: [],
      changes: [
        { by: "Jordan Lee", what: "Marked an alert as handled: the monthly AI budget" },
        {},
      ],
    });
    expect(opened()).toHaveLength(1);
  });

  it("can't reach another organisation's", async () => {
    await db.query("INSERT INTO organisations (id, name) VALUES ('other', 'Other')");
    const { rows } = await db.query<{ id: string }>(
      "INSERT INTO alerts (org_id, kind, subject) VALUES ('other', 'queue', 'queue') RETURNING id",
    );
    const { call } = workApp(db);
    const path = `/alerts/${rows[0]?.id ?? ""}/handled`;
    expect((await call("p-jordan", "POST", path)).status).toBe(404);
    expect(await open()).toEqual([]);
  });
});

describe("uptime", () => {
  /** A row for each minute from `from` to `to` minutes ago. */
  const up = (from: number, to: number, part = "server") =>
    db.query(
      `INSERT INTO heartbeats (part, minute)
       SELECT $3, date_trunc('minute', now()) - n * interval '1 minute'
         FROM generate_series($2::int, $1::int) n ON CONFLICT DO NOTHING`,
      [from, to, part],
    );

  it("says nothing until there's a day of minutes", async () => {
    expect(await uptime(db, "server")).toEqual({ percent: null, since: null });
    await up(600, 1);
    const { percent, since } = await uptime(db, "server");
    expect(percent).toBeNull();
    expect(since).toBeTypeOf("string");
  });

  it("counts a missing minute as down, and never rounds up to 100", async () => {
    await up(2000, 1);
    expect((await uptime(db, "server")).percent).toBe(100);
    await db.query(
      "DELETE FROM heartbeats WHERE minute = date_trunc('minute', now()) - interval '9 minutes'",
    );
    expect((await uptime(db, "server")).percent).toBe(99.9);
    // The engine has its own.
    expect((await uptime(db, "engine")).percent).toBeNull();
  });

  it("covers 30 days, and forgets older minutes", async () => {
    await up(41 * 1440, 41 * 1440 - 5);
    await up(29 * 1440, 1);
    expect((await uptime(db, "server")).percent).toBe(96.6);
    await beat(db, "server");
    await beat(db, "server");
    const { rows } = await db.query<{ n: number }>("SELECT count(*)::int AS n FROM heartbeats");
    expect(rows[0]?.n).toBe(29 * 1440 + 1);
  });

  it("comes from the server's own watch, and from each engine's check-in", async () => {
    const stop = startWatch(db, log, { mail: "no-server", origin: "https://desk.example.org" });
    await stop();
    await checkIn(db, { id: "w", hasModel: true });
    const { rows } = await db.query("SELECT part FROM heartbeats ORDER BY part");
    expect(rows).toEqual([{ part: "engine" }, { part: "server" }]);
  });
});

describe("the figures on Home", () => {
  it("measures speed from real records, once there are three", async () => {
    // A version never changes, so the test puts the dates in by hand.
    await db.exec("ALTER TABLE design_versions DISABLE TRIGGER USER");
    // Drafted 10, 20 and 45 minutes after it came in, and signed after 1, 2 and 6 days.
    for (const [minutes, days] of [
      [10, 1],
      [20, 2],
      [45, 6],
    ] as const) {
      expect((await administratorHome(db, ORG)).speed.signed.averageHours).toBeNull();
      const { id } = await submit();
      await run();
      const decision = (await designs(db).decisions(ORG)).find(
        (each) => each.record.designId === id,
      );
      await designs(db).sign(ORG, decision?.record.id ?? "", {
        result: "approve",
        conditions: [],
        reasons: "Fine.",
        byId: "p-alex",
        byName: "Alex Reid",
      });
      await db.query(
        `UPDATE design_versions SET submitted_at = now() - $2 * interval '1 day' WHERE design_id = $1`,
        [id, days],
      );
      await db.query(
        `UPDATE jobs SET finished_at = now() - $2 * interval '1 day' + $3 * interval '1 minute'
          WHERE ref IN (SELECT id::text FROM design_reviews WHERE design_id = $1)`,
        [id, days, minutes],
      );
    }
    const { speed } = await administratorHome(db, ORG);
    expect(speed.signed.count).toBe(3);
    expect(speed.signed.averageHours).toBeCloseTo(72, 0);
    expect(speed.drafts).toMatchObject({ count: 3, inTime: 2 });
    expect(speed.drafts.averageMinutes).toBeCloseTo(25, 0);
  });
});

const config = (over = {}) =>
  loadConfig({
    ENVIRONMENT: "local",
    SESSION_KEY: "s".repeat(64),
    COOKIE_SECURE: "false",
    DATABASE_URL: "postgres://not-used-in-tests",
    ...over,
  });

describe("for the organisation's own monitoring", () => {
  const token = "m".repeat(40);
  const get = (path: string, on: ReturnType<typeof config>, auth?: string) =>
    createApp(on, db).request(path, { headers: auth ? { Authorization: auth } : {} });

  it("has no metrics without a token, and none for the wrong one", async () => {
    expect((await get("/metrics", config())).status).toBe(404);
    const on = config({ METRICS_TOKEN: token });
    expect((await get("/metrics", on)).status).toBe(401);
    expect((await get("/metrics", on, `Bearer ${"x".repeat(40)}`)).status).toBe(401);
    expect(() => config({ METRICS_TOKEN: "short" })).toThrow(/METRICS_TOKEN/);
    expect(() => config({ METRICS_TOKEN: "s".repeat(64) })).toThrow(/METRICS_TOKEN/);
  });

  it("gives numbers in the common text format, with no names or design's words", async () => {
    await submit("Secret project");
    await setBudget(db, ORG, 10, "p-jordan");
    await saveUsage(db, {
      ...{ orgId: ORG, kind: DESIGN_REVIEW, ref: "r", agent: null, model: "a-model" },
      ...{ input: 10, output: 5 },
    });
    await spend(9);
    await check();
    const response = await get("/metrics", config({ METRICS_TOKEN: token }), `Bearer ${token}`);
    expect(response.headers.get("Content-Type")).toBe("text/plain; version=0.0.4; charset=utf-8");
    const text = await response.text();
    for (const line of [
      'archdesk_jobs{kind="design-review",status="queued"} 1',
      "archdesk_engines 0",
      "archdesk_month_cost_usd 9",
      "archdesk_month_tokens 17",
      'archdesk_alerts_open{kind="budget"} 1',
      'archdesk_alerts_open{kind="queue"} 0',
      "archdesk_sign_in_failures_hour 0",
    ]) {
      expect(text.split("\n")).toContain(line);
    }
    for (const line of text.trimEnd().split("\n")) {
      expect(line).toMatch(/^(# (HELP|TYPE) archdesk_\w+ .+|archdesk_\w+(\{[^}]+\})? [\d.e+-]+)$/);
    }
    expect(text).not.toMatch(/Secret|health-assist|Sam|Rivera|D-\d/);
  });

  it("is ready when the database answers, and says how the engine is", async () => {
    const ready = async () => {
      const response = await get("/api/ready", config());
      return [response.status, ((await response.json()) as { engine: string }).engine];
    };
    expect(await ready()).toEqual([200, "not-running"]);
    await checkIn(db, { id: "w", hasModel: false });
    expect(await ready()).toEqual([200, "no-model"]);
    await checkIn(db, { id: "w", hasModel: true });
    expect(await ready()).toEqual([200, "running"]);
    const gone = await testDb();
    await gone.close();
    expect((await createApp(config(), gone).request("/api/ready")).status).toBe(503);
  });
});

describe("the log", () => {
  it("follows one design from intake to signature by one id, and never holds its words", async () => {
    const written: string[] = [];
    vi.spyOn(console, "log").mockImplementation((line: string) => void written.push(line));
    vi.spyOn(console, "error").mockImplementation((line: string) => void written.push(line));
    const { call, send } = workApp(db);
    const text = `# Zebra crossing\n\n## Summary\n\nWalrus words.\n\n## Diagram\n\nWalrus to model.\n
## Data\n\nWalrus names.\n\n## Systems\n\nWalrus store.\n`;
    const { id } = await send("p-tom", text, { name: "Zebra" });
    const loop = createLoop({
      db,
      handlers: {
        [DESIGN_REVIEW]: designReview({ modelsFor: () => standInTeam([RULE], {}) }),
      },
      hasModel: true,
      pollMs: 10,
    });
    loop.start();
    await loop.idle();
    await loop.close();
    const decision = (await designs(db).decisions(ORG))[0]?.record.id ?? "";
    const signed = await call("p-alex", "POST", `/decisions/${decision}/decide`, {
      result: "approve",
      reasons: "Walrus reasons.",
    });
    expect(signed.status).toBe(200);

    const trace = (await designs(db).version(ORG, id))?.design.traceId;
    const all = written.map((line) => JSON.parse(line) as { event: string } & LogFields);
    const events = all.filter((line) => line.trace === trace).map((line) => line.event);
    expect(events[0]).toBe("change");
    expect(events.slice(1, 3)).toEqual(["job-started", "model-called"]);
    expect(events.filter((event) => event === "model-called")).toHaveLength(6);
    expect(events.slice(-2)).toEqual(["job-ended", "change"]);
    expect(all.at(-1)).toMatchObject({
      ...{ design: id, person: "p-alex", action: "decisions.decide", status: 200 },
      route: "/decisions/:id/decide",
    });
    expect(written.join("\n")).not.toMatch(/walrus|zebra/i);
  });

  it("says where an error came from, without its message", () => {
    const error = Object.assign(new TypeError("Walrus\n    at walrus (words)"), { code: "23505" });
    const safe = failureOf(error);
    expect(safe).toMatchObject({ level: "error", error: "TypeError", code: "23505" });
    expect(safe.at?.[0]).toContain("monitoring.test.ts");
    expect(JSON.stringify(safe)).not.toMatch(/walrus/i);
    expect(failureOf("Walrus")).toEqual({ level: "error", error: "string" });
  });
});

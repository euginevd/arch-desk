// The engine's own process (#79): ten jobs at once, a crash carried on from the last saved step, a
// worker that lost its lease shut out, and a clean stop. PGlite runs one query at a time, so what
// real row locks do is checked by hand against Postgres.
import type { Db } from "@arch-desk/api/db";
import {
  cancel,
  enqueue,
  finish,
  latest,
  LeaseLost,
  MAX_CRASHES,
  resume,
} from "@arch-desk/api/jobs";
import { createLoop, type JobHandler, type Loop, type LoopOptions } from "@arch-desk/api/loop";
import { DESK_QUESTION } from "@arch-desk/api/desk";
import { DRAFT_PICTURE } from "@arch-desk/api/draft-pictures";
import { BUSINESS_CASE } from "@arch-desk/api/case-writer";
import { REQUEST_ADVICE } from "@arch-desk/api/request-adviser";
import { REQUEST_TURN } from "@arch-desk/api/request-helper";
import { FACTORY_STEP } from "@arch-desk/api/factory";
import { DRAFT_HELP } from "@arch-desk/api/draft-help";
import { DRAFT_TURN } from "@arch-desk/api/drafts";
import { PORTFOLIO_PLAN } from "@arch-desk/api/portfolio";
import { FINDING_QUESTION } from "@arch-desk/api/questions";
import { MODEL_TEST } from "@arch-desk/api/model-tests";
import { GO_LIVE_REVIEW, reviews } from "@arch-desk/api/reviews";
import { goLiveReview } from "@arch-desk/api/runner";
import { THREAT_MODEL } from "@arch-desk/api/threat-models";
import { cuttable, testDb } from "@arch-desk/api/testing";
import { signDesign } from "@arch-desk/api/testing-go-live";
import { stubTarget } from "@arch-desk/assurance";
import { playing, standInAnalysts } from "@arch-desk/assurance/testing";
import { type Json, runWorkflow, type Stage } from "@arch-desk/engine";
import { afterEach, describe, expect, it, vi } from "vitest";
import { loadConfig } from "./config.ts";
import { handlersFor } from "./handlers.ts";
import { isAlive, markAlive } from "./health.ts";

const ORG = "financial-group";
const KIND = "design-review";
const loops: Loop[] = [];
afterEach(async () => {
  await Promise.all(loops.splice(0).map((loop) => loop.close(0)));
});

function loopOn(db: Db, handler: JobHandler, over: Partial<LoopOptions> = {}): Loop {
  const loop = createLoop({
    db,
    handlers: { [KIND]: handler },
    hasModel: true,
    pollMs: 10,
    log: () => undefined,
    ...over,
  });
  loops.push(loop);
  return loop;
}

const add = (db: Db, ref: string) => enqueue(db, { orgId: ORG, kind: KIND, ref });
const job = async (db: Db, ref: string) => {
  const found = await latest(db, { kind: KIND, ref });
  if (!found) throw new Error(`No job for ${ref}`);
  return found;
};
const expire = (db: Db) =>
  db.query("UPDATE jobs SET lease_until = now() - interval '1 second' WHERE status = 'running'");

/** Opens only when `size` callers are inside at the same time. */
function barrier(size: number) {
  let inside = 0;
  let open = () => {};
  const full = new Promise<void>((resolve) => (open = resolve));
  return {
    inside: () => inside,
    async enter() {
      if (++inside >= size) open();
      await full;
    },
  };
}

/** A handler that runs a workflow, as a design review does. */
const workflow = (steps: Stage[]): JobHandler => ({
  async run(_job, context) {
    const { store, signal } = context;
    const outcome = await runWorkflow({ steps, store, signal });
    if (outcome.status === "gap") {
      const missing = outcome.gaps.map((gap) => `${gap.step}: ${gap.reason}`).join(" ");
      await context.finish({ status: "stopped", error: missing });
    }
  },
});

describe("ten at once", () => {
  it("runs ten go-live reviews side by side, and an eleventh waits its turn", async () => {
    const db = await testDb();
    const ids: string[] = [];
    const { designId, decisionId } = await signDesign(db);
    for (let i = 0; i < 11; i++) {
      const id = `system-${String(i)}`;
      await db.query("INSERT INTO ai_systems (id, org_id, name) VALUES ($1, $2, $1)", [id, ORG]);
      const review = await reviews(db).queue({
        system: { id, orgId: ORG },
        design: { id: designId, decisionId, version: 1 },
        target: "http://127.0.0.1:1",
        repoFullName: null,
        model: "scripted",
        methodVersion: "test",
        byId: "p-alex",
      });
      ids.push(review.id);
    }
    const door = barrier(10);
    let most = 0;
    let now = 0;
    const loop = loopOn(
      db,
      { run: () => Promise.resolve() },
      {
        handlers: {
          [GO_LIVE_REVIEW]: {
            async run(each, context) {
              most = Math.max(most, ++now);
              await goLiveReview({
                model: playing(() => []),
                modelFor: standInAnalysts(),
                prepare: async () => {
                  await door.enter();
                  return { target: stubTarget("http://127.0.0.1:1"), repo: null };
                },
                budgets: {},
                log: () => undefined,
              }).run(each, context);
              now--;
            },
          },
        },
      },
    );
    loop.start();
    await loop.idle();
    expect(most).toBe(10);
    for (const id of ids) {
      expect(await reviews(db).review(id)).toMatchObject({ status: "waiting_for_plan" });
      expect(await reviews(db).steps(id)).toHaveLength(1);
    }
  });

  it("never gives one job to two workers", async () => {
    const db = await testDb();
    const ran: string[] = [];
    const handler: JobHandler = {
      run: (each) => {
        ran.push(each.ref);
        return Promise.resolve();
      },
    };
    const refs = Array.from({ length: 20 }, (_, i) => `r${String(i).padStart(2, "0")}`);
    for (const ref of refs) await add(db, ref);
    const [a, b] = [loopOn(db, handler), loopOn(db, handler)];
    a.start();
    b.start();
    await Promise.all([a.idle(), b.idle()]);
    expect(ran.sort()).toEqual(refs);
  });
});

describe("a crash", () => {
  it("carries on from the last saved step on another worker, and repeats nothing", async () => {
    const db = await testDb();
    const cut = cuttable(db);
    await add(db, "d1");
    const ran: string[] = [];
    const steps = (stuck: boolean): Stage[] => {
      const step = (name: string) => ({
        name,
        run: (): Promise<Json> => {
          ran.push(name);
          return stuck && name === "c" ? new Promise(() => {}) : Promise.resolve(`${name} done`);
        },
      });
      return [step("brief"), { parallel: ["a", "b", "c", "d"].map(step) }, step("join")];
    };
    loopOn(cut.db, workflow(steps(true))).start();
    await vi.waitFor(async () => {
      const { rows } = await db.query("SELECT step FROM job_steps");
      expect(rows).toHaveLength(4);
    });
    // Killed: it can't save, renew its lease or hand the job back.
    cut.cut();
    expect(ran.splice(0)).toEqual(["brief", "a", "b", "c", "d"]);
    const second = loopOn(db, workflow(steps(false)));
    second.start();
    await second.idle();
    // Its lease still holds, so the job isn't taken from a worker that may be alive.
    expect(ran).toEqual([]);

    await expire(db);
    await vi.waitFor(async () => {
      expect(await job(db, "d1")).toMatchObject({ status: "done", attempts: 2, crashes: 1 });
    });
    expect(ran).toEqual(["c", "join"]);
  });

  it("fails a job that keeps killing its worker, and tells the record why", async () => {
    const db = await testDb();
    await add(db, "d1");
    const told: string[] = [];
    let runs = 0;
    const loop = loopOn(db, {
      run: () => {
        runs++;
        return new Promise(() => {});
      },
      failed: (_tx, _job, reason) => {
        told.push(reason);
        return Promise.resolve();
      },
    });
    loop.start();
    for (let i = 1; i <= MAX_CRASHES; i++) {
      await vi.waitFor(() => {
        expect(runs).toBe(i);
      });
      await expire(db);
    }
    await vi.waitFor(async () => {
      expect((await job(db, "d1")).status).toBe("failed");
    });
    const reason = "The engine stopped 3 times while working on this, so it won't try again.";
    expect((await job(db, "d1")).error).toBe(reason);
    expect(told).toEqual([reason]);
    expect(runs).toBe(MAX_CRASHES);
  });
});

describe("a worker that lost its lease", () => {
  it("can't save a step, add to the record or finish, and is told to stop", async () => {
    const db = await testDb();
    await add(db, "d1");
    type Context = Parameters<JobHandler["run"]>[1];
    const contexts: Context[] = [];
    const handler: JobHandler = {
      run: (_job, context) => {
        contexts.push(context);
        return new Promise((resolve) => {
          context.signal.addEventListener("abort", () => {
            resolve();
          });
        });
      },
    };
    // The same worker takes it both times: the attempt tells the two apart.
    const loop = loopOn(db, handler, { leaseMs: 150 });
    loop.start();
    await vi.waitFor(() => {
      expect(contexts).toHaveLength(1);
    });
    await contexts[0]?.store.save("brief", "from the first", 1);
    // Its lease ran out while it was busy, so the job is back in the queue.
    await db.query("UPDATE jobs SET status = 'queued', lease_until = NULL");
    await vi.waitFor(() => {
      expect(contexts).toHaveLength(2);
    });
    const [zombie, owner] = contexts;
    if (!zombie || !owner) throw new Error("Both should be there");
    await expect(zombie.store.save("a", "too late", 1)).rejects.toThrow(LeaseLost);
    await expect(zombie.db.query("SELECT 1")).rejects.toThrow(LeaseLost);
    await expect(zombie.finish({ status: "done" })).rejects.toThrow(LeaseLost);
    await vi.waitFor(() => {
      expect(zombie.signal.aborted).toBe(true);
    });
    expect(owner.signal.aborted).toBe(false);
    expect(await owner.store.load()).toEqual({ brief: "from the first" });
    await owner.finish({ status: "done" });
    expect((await job(db, "d1")).status).toBe("done");
  });

  it("keeps a job for as long as it renews the lease", async () => {
    const db = await testDb();
    await add(db, "d1");
    let runs = 0;
    const loop = loopOn(
      db,
      {
        run: async () => {
          runs++;
          await new Promise((done) => setTimeout(done, 700));
        },
      },
      { leaseMs: 300 },
    );
    loop.start();
    await loop.idle();
    expect(runs).toBe(1);
    expect(await job(db, "d1")).toMatchObject({ status: "done", crashes: 0 });
  });
});

describe("how a job ends", () => {
  it("stops with the gap named after a step fails twice, then carries on from it", async () => {
    const db = await testDb();
    const id = await add(db, "d1");
    let broken = true;
    const ran: string[] = [];
    const step = (name: string) => ({
      name,
      run: () => {
        ran.push(name);
        return broken && name === "security"
          ? Promise.reject(new Error("The wrong format."))
          : Promise.resolve(name);
      },
    });
    const loop = loopOn(
      db,
      workflow([step("brief"), { parallel: [step("security"), step("domain")] }]),
    );
    loop.start();
    await loop.idle();
    expect(ran.splice(0)).toEqual(["brief", "security", "domain", "security"]);
    expect(await job(db, "d1")).toMatchObject({
      status: "stopped",
      error: "security: The wrong format.",
    });
    broken = false;
    expect(await resume(db, id)).toBe(true);
    await loop.idle();
    expect(ran).toEqual(["security"]);
    expect((await job(db, "d1")).status).toBe("done");
  });

  it("fails when the work throws, and saves that with the record or not at all", async () => {
    const db = await testDb();
    await add(db, "d1");
    const loop = loopOn(db, {
      run: () => Promise.reject(new Error("a detail for the log")),
      failed: async (tx) => {
        await tx.query("INSERT INTO engine_status (worker, has_model) VALUES ('note', false)");
      },
    });
    loop.start();
    await loop.idle();
    expect(await job(db, "d1")).toMatchObject({
      status: "failed",
      error: "The engine hit an error while working on this.",
    });
    expect((await db.query("SELECT 1 FROM engine_status WHERE worker = 'note'")).rows).toHaveLength(
      1,
    );

    await add(db, "d2");
    await db.query(
      "UPDATE jobs SET status = 'running', worker = 'w', attempts = 1, lease_until = now() + interval '1 hour' WHERE ref = 'd2'",
    );
    const { id } = await job(db, "d2");
    await expect(
      finish(db, { id, worker: "w", attempt: 1 }, { status: "done" }, () =>
        Promise.reject(new Error("The record wasn't saved.")),
      ),
    ).rejects.toThrow("The record wasn't saved.");
    expect((await job(db, "d2")).status).toBe("running");
  });

  it("tells running work to stop when its job is cancelled", async () => {
    const db = await testDb();
    await add(db, "d1");
    let stopped = false;
    const loop = loopOn(
      db,
      {
        run: (_job, { signal }) =>
          new Promise((resolve) => {
            signal.addEventListener("abort", () => {
              stopped = true;
              resolve();
            });
          }),
      },
      { leaseMs: 150 },
    );
    loop.start();
    await vi.waitFor(async () => {
      expect((await job(db, "d1")).status).toBe("running");
    });
    expect(await cancel(db, { kind: KIND, ref: "d1" }, { onlyIdle: true })).toBe(false);
    expect(await cancel(db, { kind: KIND, ref: "d1" })).toBe(true);
    await loop.idle();
    expect(stopped).toBe(true);
    expect((await job(db, "d1")).status).toBe("stopped");
  });
});

describe("a clean stop, as SIGTERM asks", () => {
  it("takes nothing new and lets running work finish", async () => {
    const db = await testDb();
    await add(db, "d1");
    let open = () => {};
    const gate = new Promise<void>((resolve) => (open = resolve));
    const loop = loopOn(db, { run: () => gate }, { concurrency: 1 });
    loop.start();
    await vi.waitFor(async () => {
      expect((await job(db, "d1")).status).toBe("running");
    });
    await add(db, "d2");
    const closed = loop.close(5000);
    open();
    await closed;
    expect((await job(db, "d1")).status).toBe("done");
    expect(await job(db, "d2")).toMatchObject({ status: "queued", attempts: 0 });
    // It checked out, so the server doesn't count on it.
    expect((await db.query("SELECT 1 FROM engine_status")).rows).toEqual([]);
  });

  it("hands back what isn't done in time, for another worker to carry on, and calls it no crash", async () => {
    const db = await testDb();
    await add(db, "d1");
    const ran: string[] = [];
    const steps = (stuck: boolean): Stage[] => [
      { name: "brief", run: () => Promise.resolve(ran.push("brief")) },
      {
        name: "join",
        run: () => (stuck ? new Promise<Json>(() => {}) : Promise.resolve(ran.push("join"))),
      },
    ];
    const first = loopOn(db, workflow(steps(true)));
    first.start();
    await vi.waitFor(() => {
      expect(ran).toEqual(["brief"]);
    });
    await first.close(20);
    expect(await job(db, "d1")).toMatchObject({ status: "queued", worker: null, crashes: 0 });
    const second = loopOn(db, workflow(steps(false)));
    second.start();
    await second.idle();
    expect(ran).toEqual(["brief", "join"]);
    expect((await job(db, "d1")).status).toBe("done");
  });
});

describe("the engine's settings", () => {
  const env = { ENVIRONMENT: "local", DATABASE_URL: "postgres://not-used" };

  it("needs only a database, and runs ten at once", () => {
    expect(loadConfig(env)).toMatchObject({ WORKER_CONCURRENCY: 10 });
    expect(() => loadConfig({})).toThrow(/The engine's settings are wrong/);
    expect(() => loadConfig({ ...env, WORKER_CONCURRENCY: "0" })).toThrow(/WORKER_CONCURRENCY/);
  });

  it("claims reviews only with a model key, so without one they wait", async () => {
    const db = await testDb();
    expect(handlersFor(loadConfig({ ...env, ANTHROPIC_API_KEY: "" }), db)).toEqual({});
    const config = loadConfig({ ...env, ANTHROPIC_API_KEY: "not-a-key" });
    expect(Object.keys(handlersFor(config, db))).toEqual([
      KIND,
      FINDING_QUESTION,
      THREAT_MODEL,
      DESK_QUESTION,
      DRAFT_TURN,
      DRAFT_HELP,
      DRAFT_PICTURE,
      REQUEST_TURN,
      REQUEST_ADVICE,
      BUSINESS_CASE,
      FACTORY_STEP,
      PORTFOLIO_PLAN,
      MODEL_TEST,
      GO_LIVE_REVIEW,
    ]);
  });

  it("is healthy only while it keeps checking in", () => {
    const file = `${process.env.TMPDIR ?? "/tmp"}/worker-health-${String(process.pid)}`;
    expect(isAlive(file)).toBe(false);
    markAlive(file);
    expect(isAlive(file)).toBe(true);
    expect(isAlive(file, Date.now() + 31_000)).toBe(false);
  });
});

// The durable workflow (#79): saved as it goes, carried on after a crash, stopped with a named gap.
import { describe, expect, it } from "vitest";
import {
  type Json,
  runWorkflow,
  type Stage,
  type StepStore,
  type WorkflowEvent,
} from "./workflow.ts";

function memory(saved: Record<string, Json> = {}) {
  const attempts: Record<string, number> = {};
  const store: StepStore = {
    load: () => Promise.resolve({ ...saved }),
    save: (step, result, tries) => {
      saved[step] = result;
      attempts[step] = tries;
      return Promise.resolve();
    },
  };
  return { store, saved, attempts };
}

const say = (name: string, ran?: string[]) => ({
  name,
  run: () => {
    ran?.push(name);
    return Promise.resolve(`${name} done`);
  },
});

/** The shape a design review has: a brief, four at once, then a join. */
const design = (
  ran: string[],
  over: Partial<Record<string, () => Promise<Json>>> = {},
): Stage[] => {
  const step = (name: string) => {
    const usual = say(name, ran);
    return { name, run: over[name] ?? usual.run };
  };
  return [step("brief"), { parallel: ["a", "b", "c", "d"].map(step) }, step("join")];
};

describe("a workflow", () => {
  it("runs the stages in order and saves each result as JSON", async () => {
    const { store, saved } = memory();
    const ran: string[] = [];
    const outcome = await runWorkflow({
      store,
      steps: [
        ...design(ran),
        {
          name: "count",
          run: ({ results }) =>
            Promise.resolve({ read: Object.keys(results), at: new Date(0) as unknown as Json }),
        },
      ],
    });
    expect(ran).toEqual(["brief", "a", "b", "c", "d", "join"]);
    expect(outcome.status).toBe("done");
    expect(saved.count).toEqual({
      read: ["brief", "a", "b", "c", "d", "join"],
      at: "1970-01-01T00:00:00.000Z",
    });
    expect(outcome.results).toEqual(saved);
  });

  it("really runs a group side by side", async () => {
    let inside = 0;
    let open = () => {};
    const all = new Promise<void>((resolve) => (open = resolve));
    const meet = async () => {
      if (++inside === 4) open();
      await all;
      return "met";
    };
    const outcome = await runWorkflow({
      store: memory().store,
      timeoutMs: 2000,
      steps: design([], { a: meet, b: meet, c: meet, d: meet }),
    });
    expect(outcome.status).toBe("done");
  });

  it("carries on with only what isn't saved, and siblings still can't see each other", async () => {
    const { store } = memory({ brief: "saved brief", a: "saved a", c: "saved c" });
    const ran: string[] = [];
    const seen: Json[] = [];
    const steps = design(ran);
    const outcome = await runWorkflow({
      store,
      steps: steps.map((stage) =>
        "parallel" in stage
          ? {
              parallel: stage.parallel.map((step) => ({
                ...step,
                run: (context: Parameters<typeof step.run>[0]) => {
                  seen.push({ ...context.results });
                  return step.run(context);
                },
              })),
            }
          : stage,
      ),
    });
    expect(ran).toEqual(["b", "d", "join"]);
    expect(seen).toEqual([{ brief: "saved brief" }, { brief: "saved brief" }]);
    expect(outcome.results).toMatchObject({ a: "saved a", b: "b done", join: "join done" });
  });

  it("tries a failed step once more", async () => {
    const { store, attempts } = memory();
    const events: WorkflowEvent[] = [];
    let tries = 0;
    const outcome = await runWorkflow({
      store,
      onEvent: (event) => void events.push(event),
      steps: [
        {
          name: "flaky",
          run: () => (++tries === 1 ? Promise.reject(new Error("No answer.")) : Promise.resolve(1)),
        },
      ],
    });
    expect(outcome.status).toBe("done");
    expect(attempts).toEqual({ flaky: 2 });
    expect(events).toEqual([
      { kind: "started", step: "flaky", attempt: 1 },
      { kind: "retrying", step: "flaky", reason: "No answer." },
      { kind: "started", step: "flaky", attempt: 2 },
      { kind: "saved", step: "flaky" },
    ]);
  });

  it("stops with the gap named after two failures, once the siblings have saved", async () => {
    const { store, saved } = memory();
    const ran: string[] = [];
    let tries = 0;
    const outcome = await runWorkflow({
      store,
      steps: design(ran, {
        b: () => {
          tries++;
          return Promise.reject(new Error("The wrong format."));
        },
        d: async () => {
          await new Promise((done) => setTimeout(done, 30));
          return "slow but fine";
        },
      }),
    });
    expect(tries).toBe(2);
    expect(outcome).toMatchObject({
      status: "gap",
      gaps: [{ step: "b", reason: "The wrong format." }],
    });
    expect(Object.keys(saved).sort()).toEqual(["a", "brief", "c", "d"]);
    // The cause is fixed: it carries on from the step that failed.
    const again: string[] = [];
    expect((await runWorkflow({ store, steps: design(again) })).status).toBe("done");
    expect(again).toEqual(["b", "join"]);
  });

  it("counts coming back with nothing as a failure", async () => {
    for (const nothing of [null, undefined as unknown as Json]) {
      const outcome = await runWorkflow({
        store: memory().store,
        steps: [{ name: "quiet", run: () => Promise.resolve(nothing) }],
      });
      expect(outcome).toMatchObject({
        status: "gap",
        gaps: [{ step: "quiet", reason: "It came back with nothing." }],
      });
    }
  });

  it("gives a step its time and no more, even one that ignores its signal", async () => {
    let told = 0;
    const outcome = await runWorkflow({
      store: memory().store,
      timeoutMs: 60_000,
      steps: [
        {
          name: "stuck",
          timeoutMs: 20,
          run: ({ signal }) => {
            signal.addEventListener("abort", () => told++);
            return new Promise<Json>(() => {});
          },
        },
      ],
    });
    expect(told).toBe(2);
    expect(outcome).toMatchObject({
      status: "gap",
      gaps: [{ step: "stuck", reason: "It ran out of time after 0.02 seconds." }],
    });
  });

  it("stops when asked, without calling it a failure", async () => {
    const stop = new AbortController();
    const { store, saved } = memory();
    const outcome = await runWorkflow({
      store,
      signal: stop.signal,
      steps: [
        say("first"),
        {
          name: "second",
          run: () => {
            stop.abort();
            return new Promise<Json>(() => {});
          },
        },
        say("third"),
      ],
    });
    expect(outcome).toEqual({ status: "stopped", results: { first: "first done" } });
    expect(saved).toEqual({ first: "first done" });
  });

  it("ends the run, and the siblings, when a result can't be saved", async () => {
    let siblingStopped = false;
    const store: StepStore = {
      load: () => Promise.resolve({}),
      save: () => Promise.reject(new Error("The lease is gone.")),
    };
    await expect(
      runWorkflow({
        store,
        steps: [
          {
            parallel: [
              say("quick"),
              {
                name: "slow",
                run: ({ signal }) =>
                  new Promise<Json>(() => {
                    signal.addEventListener("abort", () => (siblingStopped = true));
                  }),
              },
            ],
          },
        ],
      }),
    ).rejects.toThrow("The lease is gone.");
    expect(siblingStopped).toBe(true);
  });

  it("refuses two steps with one name", async () => {
    await expect(
      runWorkflow({ store: memory().store, steps: [say("x"), { parallel: [say("x")] }] }),
    ).rejects.toThrow("Two steps are called x");
  });
});

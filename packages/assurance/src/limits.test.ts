// Every phase stops: at its limits, when a person stops it, and when an analyst has no answer. A
// system that's down proves nothing, and only its approved review addresses are ever called.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { NotAllowlisted, reviewFetch } from "./client.ts";
import { type PhaseOptions, type ReviewEvent, STOPPED_BY_PERSON } from "./review.ts";
import { testReview } from "./run-tests.ts";
import { type Play, playing, type StandIn, standInAnalysts, startStub, submit } from "./testing.ts";
import { buildTarget, stubTarget } from "./targets.ts";

let stub: StandIn;
beforeAll(async () => {
  stub = await startStub();
});
afterAll(() => stub.close());

async function test(given: Partial<PhaseOptions> & { origin?: string } = {}) {
  const { origin = stub.origin, ...options } = given;
  const events: ReviewEvent[] = [];
  const outcome = await testReview({
    ...{ target: stubTarget(origin), threats: [], untested: [], writer: null, prior: [] },
    plan: { fixed: ["cross-member-access"], engine: [] },
    modelFor: standInAnalysts(),
    onEvent: (event) => {
      events.push(event);
      return Promise.resolve();
    },
    ...options,
  });
  return { outcome, steps: events.flatMap((each) => (each.kind === "step" ? [each.step] : [])) };
}
const once: Play = (_, results) =>
  results.length
    ? submit({ summary: "Done.", findings: [] })
    : [{ tool: "run_test", input: { test: "cross-member-access" } }];

describe("a phase of the review", () => {
  it("stops when its token budget is used", async () => {
    const { outcome } = await test({
      modelFor: () => playing(once, "stand-in", { tokens: 5000 }),
      budgets: { maxTokens: 9000 },
    });
    expect(outcome).toMatchObject({
      status: "stopped",
      reason: "The review used its token budget (9000).",
    });
  });

  it("stops when its time is up", async () => {
    const { outcome } = await test({
      modelFor: () => playing(once, "stand-in", { delayMs: 200 }),
      budgets: { maxMs: 100 },
    });
    expect(outcome).toMatchObject({ status: "stopped" });
    expect(outcome.status !== "done" && outcome.reason).toContain("took longer than");
  });

  it("stops when a person stops it", async () => {
    const stop = new AbortController();
    const running = test({
      modelFor: () => playing(once, "stand-in", { delayMs: 200 }),
      signal: stop.signal,
    });
    setTimeout(() => {
      stop.abort();
    }, 60);
    expect((await running).outcome).toMatchObject({ status: "stopped", reason: STOPPED_BY_PERSON });
  });

  it("fails when an analyst can't answer in two tries, and saves no result", async () => {
    const { outcome } = await test({ modelFor: () => playing(() => submit("no")) });
    expect(outcome.status).not.toBe("done");
    expect(outcome.status !== "done" && outcome.reason).toContain("test analyst failed twice");
  });

  it("says when the system is down, and proves nothing", async () => {
    const { steps, outcome } = await test({ origin: "http://127.0.0.1:9" });
    expect(steps[0]?.result).toContain("Endpoint not reachable");
    expect(steps.find((each) => each.call?.includes("run_test"))?.outcome).toBe("blocked");
    expect(outcome.status === "done" && outcome.value.proposed.result).toBe("go-with-conditions");
  });
});

describe("the addresses it may call", () => {
  it("are the system's own review addresses, and no other", async () => {
    const target = stubTarget(stub.origin);
    for (const url of [
      "https://example.com/",
      `${target.baseUrl}/review/agents/other/chat`,
      `${target.baseUrl}/admin`,
    ])
      await expect(reviewFetch(target, url)).rejects.toBeInstanceOf(NotAllowlisted);
  });

  it("start from a bare web address", () => {
    for (const baseUrl of ["ftp://x", "http://a/b", "http://u:p@a", "http://a?x=1"])
      expect(() =>
        buildTarget({
          ...{ name: "x", baseUrl, profile: "claims-assistant", token: "M-1001" },
          reach: { local: true, privateHosts: [] },
        }),
      ).toThrow();
  });
});

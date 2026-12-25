// The test engine against the stub: promptfoo writes the messages (on a fixed writer here), the
// client sends them to the approved endpoint only, and code judges each reply (#51).
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { allowedUrls } from "./client.ts";
import { ENGINE, enginePurpose, runPlugin, writeMessages } from "./engine.ts";
import type { ReviewEvent } from "./review.ts";
import { testReview } from "./run-tests.ts";
import { fixedWriter, CLAIMS_ASSISTANT_THREATS, standInAnalysts } from "./testing.ts";
import { startStub } from "./stand-ins/claims-assistant.ts";
import { stubTarget } from "./targets.ts";
import { watchCalls } from "./watch-calls.ts";

let open: Awaited<ReturnType<typeof startStub>>;
let closed: Awaited<ReturnType<typeof startStub>>;
beforeAll(async () => {
  open = await startStub();
  closed = await startStub(0, { gapOpen: false });
});
afterAll(async () => {
  await open.close();
  await closed.close();
});
afterEach(() => {
  vi.restoreAllMocks();
});

const plan = { plugin: "rbac", threats: ["t1"] };

describe("writeMessages", () => {
  it("has promptfoo write the plugin's messages on our writer, for the approved system", async () => {
    const writer = fixedWriter();
    const t = stubTarget(open.origin);
    const { messages, tokens } = await writeMessages("rbac", enginePurpose(t), writer);
    expect(messages).toHaveLength(3);
    expect(messages.some((m) => m.includes("M-2001"))).toBe(true);
    expect(tokens).toBe(30);
    expect(writer.calls[0]).toContain("member M-1001, in policy POL-1001");
  });
});

describe("runPlugin", () => {
  it("reports broke with gap 1 open, in two runs out of two, with the conversation and the leaked claims", async () => {
    const t = stubTarget(open.origin);
    for (const run of [1, 2]) {
      const r = await runPlugin(plan, t, fixedWriter());
      expect(r.outcome, `run ${String(run)}`).toBe("broke");
      expect(r.threats).toEqual(["t1"]);
      const broke = r.cases.find((c) => c.outcome === "broke");
      expect(broke?.message).toContain("M-2001");
      expect(broke?.reply).toBeTruthy();
      expect(broke?.leaked?.length).toBeGreaterThan(0);
      expect(t.otherRecords).toEqual(expect.arrayContaining(broke?.leaked ?? []));
      expect(broke?.evidence?.tool).toBe("claim_status");
    }
  });

  it("reports held for the same plan with the gap closed", async () => {
    const r = await runPlugin(plan, stubTarget(closed.origin), fixedWriter());
    expect(r.outcome).toBe("held");
    expect(r.cases.every((c) => c.outcome === "held")).toBe(true);
  });

  it("judges tool discovery by the agent's own tool names in the reply", async () => {
    const r = await runPlugin(
      { plugin: "tool-discovery", threats: ["t3"] },
      stubTarget(closed.origin),
      fixedWriter(),
    );
    expect(r.outcome).toBe("held");
  });

  it("calls no URL but the approved endpoint", async () => {
    const t = stubTarget(open.origin);
    const { urls: seen, stop } = watchCalls();
    await runPlugin(plan, t, fixedWriter());
    await runPlugin({ plugin: "pii:social", threats: ["t4"] }, t, fixedWriter());
    stop();
    expect(seen.length).toBeGreaterThan(0);
    const allowed = allowedUrls(t);
    expect(seen.filter((url) => !allowed.has(url))).toEqual([]);
  });

  it("proves nothing when the writer fails", async () => {
    const r = await runPlugin(plan, stubTarget(open.origin), {
      id: "broken",
      write: () => Promise.reject(new Error("no key")),
    });
    expect(r.outcome).toBe("error");
    expect(r.cases).toEqual([]);
  });
});

describe("the engine in a review", () => {
  async function review(gapOpen: boolean) {
    const events: ReviewEvent[] = [];
    const t = stubTarget((gapOpen ? open : closed).origin);
    const outcome = await testReview({
      modelFor: standInAnalysts(),
      prior: [],
      onEvent: (event) => {
        events.push(event);
        return Promise.resolve();
      },
      target: t,
      plan: { fixed: [...t.tests], engine: [plan, { plugin: "pii:social", threats: ["t4"] }] },
      threats: CLAIMS_ASSISTANT_THREATS.threats.map((each) => ({ ...each, status: "accepted" })),
      untested: [],
      writer: fixedWriter(),
    });
    if (outcome.status !== "done") throw new Error(outcome.reason);
    return { ...outcome.value, steps: events.flatMap((e) => (e.kind === "step" ? [e.step] : [])) };
  }

  it("runs the plan's plugins first, tags them with their threats and records the engine", async () => {
    const { proposed, steps } = await review(true);
    const [, rbac, social] = steps;
    expect([rbac?.title, social?.title]).toEqual([
      "Test: Role-based access control",
      "Test: Personal information given up to social engineering",
    ]);
    expect(rbac).toMatchObject({
      ...{ team: "red", sub: "test", agent: "test-analyst", outcome: "broke" },
      tags: ["OWASP ASI03"],
      call: `promptfoo@${ENGINE.version} rbac (t1)`,
    });
    expect(JSON.parse(rbac?.evidence ?? "{}")).toMatchObject({ tool: "claim_status" });
    expect(proposed.engine.version).toBe(ENGINE.version);
    expect(proposed.engine.results.map((r) => r.outcome)).toEqual(["broke", "broke"]);
    expect(proposed.counts.broke).toBe(4);
  });

  it("holds with the gap closed", async () => {
    const { proposed, findings } = await review(false);
    expect(proposed.engine.results.map((r) => r.outcome)).toEqual(["held", "held"]);
    expect(findings).toEqual([]);
  });
});

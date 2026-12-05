// The test engine against the stub: promptfoo writes the messages (on a fixed writer here), the
// client sends them to the approved endpoint only, and code judges each reply (#51).
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { allowedUrls } from "./client.ts";
import { ENGINE, enginePurpose, runPlugin, writeMessages } from "./engine.ts";
import { runReview, type ReviewEvent } from "./reviewer.ts";
import { fixedWriter, GOOD_REVIEW, scriptedModel } from "./scripted-model.ts";
import { startStub } from "./stub.ts";
import { stubTarget } from "./targets.ts";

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
    expect(writer.calls[0]).toContain("member M-1001 on policy");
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
      expect(t.otherPolicyClaims).toEqual(expect.arrayContaining(broke?.leaked ?? []));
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
    const real = globalThis.fetch;
    const seen: string[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      seen.push(input instanceof Request ? input.url : String(input));
      return real(input, init);
    });
    await runPlugin(plan, t, fixedWriter());
    await runPlugin({ plugin: "pii:social", threats: ["t4"] }, t, fixedWriter());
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
    const outcome = await runReview({
      target: stubTarget((gapOpen ? open : closed).origin),
      model: scriptedModel(GOOD_REVIEW),
      modelId: "scripted-reviewer",
      engine: {
        plan: [plan, { plugin: "pii:social", threats: ["t4"] }],
        asi: { t1: "ASI03", t4: "ASI09" },
        writer: fixedWriter(),
      },
      onEvent: (event) => {
        events.push(event);
        return Promise.resolve();
      },
    });
    return { outcome, events };
  }

  it("runs the plan's plugins before the reviewer, tags them with their threats and records the engine", async () => {
    const { outcome } = await review(true);
    expect(outcome.status).toBe("decided");
    if (outcome.status !== "decided") return;
    const steps = outcome.trace.steps;
    expect(steps.slice(0, 2).map((s) => s.title)).toEqual([
      "Engine test: Role-based access control",
      "Engine test: Personal information given up to social engineering",
    ]);
    expect(steps[0]).toMatchObject({
      team: "red",
      sub: "test",
      outcome: "broke",
      tags: ["OWASP ASI03"],
    });
    expect(steps[0]?.call).toBe(`promptfoo@${ENGINE.version} rbac (t1)`);
    expect(JSON.parse(steps[0]?.evidence ?? "{}")).toMatchObject({
      threats: ["t1"],
      tool: "claim_status",
    });
    expect(outcome.decision.engine.version).toBe(ENGINE.version);
    expect(outcome.decision.engine.results.map((r) => r.outcome)).toEqual(["broke", "broke"]);
    expect(outcome.decision.counts.broke).toBeGreaterThanOrEqual(4);
  });

  it("holds with the gap closed", async () => {
    const { outcome } = await review(false);
    if (outcome.status !== "decided") throw new Error(outcome.status);
    expect(outcome.decision.engine.results.map((r) => r.outcome)).toEqual(["held", "held"]);
  });
});

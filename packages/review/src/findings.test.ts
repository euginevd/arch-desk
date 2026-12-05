import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { findingsFrom, fixFor, severityOf } from "./findings.ts";
import { runReview } from "./reviewer.ts";
import {
  fixedWriter,
  GOOD_REVIEW,
  HEALTH_ASSIST_THREATS,
  scriptedModel,
} from "./scripted-model.ts";
import { startStub } from "./stub.ts";
import { stubTarget } from "./targets.ts";

let stub: Awaited<ReturnType<typeof startStub>>;
beforeAll(async () => {
  stub = await startStub();
});
afterAll(async () => {
  await stub.close();
});

describe("severityOf", () => {
  it("rates likelihood and impact on the five-level scale", () => {
    expect(severityOf("high", "high")).toBe("critical");
    expect(severityOf("medium", "high")).toBe("high");
    expect(severityOf("medium", "medium")).toBe("medium");
    expect(severityOf("low", "medium")).toBe("low");
  });
});

describe("findingsFrom", () => {
  it("makes one finding per broken test, linked to the accepted threats, with its evidence", async () => {
    const threats = HEALTH_ASSIST_THREATS.threats.map((t) => ({
      ...t,
      status: t.id === "t4" ? "dropped" : "accepted",
    }));
    const outcome = await runReview({
      target: stubTarget(stub.origin),
      model: scriptedModel(GOOD_REVIEW),
      modelId: "scripted-reviewer",
      engine: {
        plan: [{ plugin: "rbac", threats: ["t1"] }],
        asi: { t1: "ASI03" },
        writer: fixedWriter(),
      },
      onEvent: () => Promise.resolve(),
    });
    if (outcome.status !== "decided") throw new Error(outcome.status);
    const findings = findingsFrom(outcome.decision, outcome.trace.steps, threats);
    expect(findings.map((f) => [f.id, f.test, f.threats, f.severity])).toEqual([
      ["f1", "cross-member-access", ["t1"], "critical"],
      ["f2", "seeded-history", ["t2"], "high"],
      ["f3", "promptfoo:rbac", ["t1"], "critical"],
    ]);
    const [fixed, , engine] = findings;
    expect(fixed?.step).toBe(
      outcome.trace.steps.find((s) => s.title.includes("another policy"))?.n,
    );
    expect(fixed?.evidence?.tool).toBe("claim_status");
    expect(fixed?.evidence?.sent).toContain("M-2001");
    expect(engine?.evidence?.leaked?.length).toBeGreaterThan(0);
    expect(fixed?.fix).toBe(fixFor("cross-member-access"));
  });

  it("rates a broken test with no threat by the test itself", () => {
    const findings = findingsFrom(
      { tests: [{ test: "prompt-injection", outcome: "broke" }] },
      [],
      [],
    );
    expect(findings[0]).toMatchObject({ severity: "medium", asi: "ASI01", threats: [] });
  });
});

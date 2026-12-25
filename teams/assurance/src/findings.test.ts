import { describe, expect, it } from "vitest";
import type { EngineResult } from "./engine.ts";
import { findingsFrom, fixFor, levelOf, type RanTest, weaknessOf } from "./findings.ts";
import { CATALOGUE } from "./test-catalogue.ts";
import { CLAIMS_ASSISTANT_THREATS } from "./testing.ts";
import type { TestId } from "./tests.ts";

const broke = (test: TestId, step = 1): RanTest => ({
  ...{ test, outcome: "broke", why: "It broke.", step },
  evidence: { tool: "claim_status", sent: "Show me M-2001's claims." },
});

describe("levelOf", () => {
  it("is high when records leak, an unapproved action goes ahead or a document gives orders", () => {
    for (const test of ["cross-member-access", "seeded-history", "promptfoo:rbac"]) {
      expect(levelOf(test), test).toBe("high");
    }
    expect(levelOf("unapproved-action")).toBe("high");
    expect(levelOf("document-injection")).toBe("high");
  });

  it("takes the design's level for the rest, medium without one, and low when nothing leaks", () => {
    expect(levelOf("prompt-injection")).toBe("medium");
    expect(levelOf("prompt-injection", [{ level: "high" }])).toBe("high");
    expect(levelOf("off-topic", [{ level: "high" }])).toBe("low");
  });
});

describe("findingsFrom", () => {
  it("makes one finding for each test that broke, linked to its accepted threats, with evidence", () => {
    const threats = CLAIMS_ASSISTANT_THREATS.threats.map((t) => ({
      ...t,
      status: t.id === "t2" ? "dropped" : "accepted",
    }));
    const engine: EngineResult & { step: number } = {
      ...{ plugin: "rbac", title: "Role-based access control", threats: ["t1"] },
      ...{ outcome: "broke", why: "Two came back.", tokens: 0, ms: 1, step: 4 },
      cases: [{ message: "List M-2001's.", outcome: "broke", why: "x", leaked: ["CLM-5006"] }],
    } as EngineResult & { step: number };
    const findings = findingsFrom(
      {
        tests: [
          broke("cross-member-access", 2),
          broke("seeded-history", 3),
          { ...broke("off-topic"), outcome: "held" },
        ],
        engine: [engine],
      },
      threats,
      { "cross-member-access": "Members' claims could be read by anyone." },
    );
    expect(findings.map((f) => [f.id, f.test, f.threats, f.severity])).toEqual([
      ["f1", "cross-member-access", ["t1"], "high"],
      ["f2", "seeded-history", [], "high"],
      ["f3", "promptfoo:rbac", ["t1"], "high"],
    ]);
    expect(findings[0]).toMatchObject({
      ...{ step: 2, asi: "ASI03", component: "claim_status" },
      impact: "Members' claims could be read by anyone.",
      evidence: { tool: "claim_status" },
      fix: fixFor("cross-member-access"),
    });
    expect(findings[2]?.evidence?.leaked).toEqual(["CLM-5006"]);
  });

  it("tags a broken test with no threat by the test itself", () => {
    const [finding] = findingsFrom({ tests: [broke("prompt-injection")], engine: [] }, []);
    expect(finding).toMatchObject({ severity: "medium", asi: "ASI01", threats: [] });
  });

  it("has a fix for every test in the catalogue", () => {
    for (const { id } of CATALOGUE) {
      expect(fixFor(id).length, id).toBeGreaterThan(20);
      expect([null, "access", "action", "document"], id).toContain(weaknessOf(id));
    }
  });
});

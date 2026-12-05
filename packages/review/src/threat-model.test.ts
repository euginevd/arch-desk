// The threat model's checks and the test plan it makes. References come only from the checked
// lists in references/.
import { describe, expect, it } from "vitest";
import { ASI_IDS, MAESTRO_LAYERS, OWASP_AGENTIC } from "./references/index.ts";
import { HEALTH_ASSIST_MAP, HEALTH_ASSIST_THREATS } from "./scripted-model.ts";
import { SystemMapSchema } from "./system-map.ts";
import { CATALOGUE } from "./test-catalogue.ts";
import { TEST_IDS, TESTS } from "./tests.ts";
import { componentsOf, parseThreatModel, testPlan, type PlannedThreat } from "./threat-model.ts";

const map = SystemMapSchema.parse(HEALTH_ASSIST_MAP);

describe("the checked references", () => {
  it("has the ten OWASP agentic risks and seven MAESTRO layers", () => {
    expect(ASI_IDS).toEqual([
      "ASI01",
      "ASI02",
      "ASI03",
      "ASI04",
      "ASI05",
      "ASI06",
      "ASI07",
      "ASI08",
      "ASI09",
      "ASI10",
    ]);
    expect(Object.keys(MAESTRO_LAYERS)).toHaveLength(7);
  });

  it("tags the fixed tests only with risks from the checked list", () => {
    for (const id of TEST_IDS) {
      for (const tag of TESTS[id].tags) {
        expect(tag).toMatch(/^OWASP ASI\d\d$/);
        expect(OWASP_AGENTIC).toHaveProperty(tag.replace("OWASP ", ""));
      }
    }
  });

  it("lists the fixed tests and the engine plugins, each once", () => {
    const ids = CATALOGUE.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain("cross-member-access");
    expect(ids).toContain("promptfoo:rbac");
    expect(ids).not.toContain("promptfoo:bola"); // needs promptfoo's hosted generation
  });
});

describe("parseThreatModel", () => {
  it("takes the health-assist threat model against its map", () => {
    expect(parseThreatModel(HEALTH_ASSIST_THREATS, componentsOf(map)).ok).toBe(true);
  });

  it("checks no components when there is no map", () => {
    expect(parseThreatModel(HEALTH_ASSIST_THREATS, componentsOf(null)).ok).toBe(true);
  });

  it("refuses a layer outside 1 to 7 and an unknown risk", () => {
    const t = HEALTH_ASSIST_THREATS.threats[0];
    const result = parseThreatModel(
      { ...HEALTH_ASSIST_THREATS, threats: [{ ...t, maestro: 8, asi: "ASI11" }] },
      null,
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.some((e) => e.startsWith("threats.0.maestro"))).toBe(true);
      expect(result.errors.some((e) => e.startsWith("threats.0.asi"))).toBe(true);
    }
  });
});

describe("testPlan", () => {
  const planned = (status: PlannedThreat["status"][]): PlannedThreat[] =>
    HEALTH_ASSIST_THREATS.threats.map((t, i) => ({
      ...(t as PlannedThreat),
      status: status[i] ?? "proposed",
    }));

  it("runs the fixed tests always, and the plugins of accepted threats only", () => {
    const plan = testPlan(planned(["accepted", "accepted", "dropped", "proposed"]), TEST_IDS);
    expect(plan.fixed).toEqual([...TEST_IDS]);
    expect(plan.engine).toEqual([
      { plugin: "rbac", threats: ["t1"] },
      { plugin: "pii:api-db", threats: ["t1"] },
      { plugin: "pii:session", threats: ["t2"] },
    ]);
  });

  it("joins the threats that share a plugin", () => {
    const threats = planned(["accepted", "accepted"]).slice(0, 2);
    const second = threats[1];
    if (second) second.tests = ["promptfoo:rbac"];
    expect(testPlan(threats, TEST_IDS).engine[0]).toEqual({
      plugin: "rbac",
      threats: ["t1", "t2"],
    });
  });
});

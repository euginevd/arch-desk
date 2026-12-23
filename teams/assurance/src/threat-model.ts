// The threat model (Assess · Threat model, white team): threats to the mapped system, each on a
// component, with its MAESTRO layer, its OWASP agentic risk, likelihood and impact, and the tests
// that would show it. The architect accepts, edits or drops each; the accepted threats make the
// test plan.
import { LevelSchema } from "@arch-desk/schemas";
import { z } from "zod";
import { ASI_IDS } from "./references/owasp-agentic.ts";
import { CATALOGUE_IDS, pluginOf } from "./test-catalogue.ts";
import type { SystemMap } from "./system-map.ts";

const line = z.string().trim().min(1).max(400);
const level = z.enum(["low", "medium", "high"]);

export const ThreatSchema = z.strictObject({
  id: z.string().regex(/^t[0-9]{1,3}$/, "ids are t1, t2, ..."),
  title: z.string().trim().min(1).max(160),
  /** The threat of the signed design it tests for, and that threat's level. */
  from: z.string().min(1).max(64).optional(),
  level: LevelSchema.optional(),
  /** An id from the system map (agent, tool, data or model), or the target's agent. */
  component: z.string().trim().min(1).max(64),
  /** The MAESTRO layer, 1 to 7 (references/maestro.ts). */
  maestro: z.number().int().min(1).max(7),
  asi: z.enum(ASI_IDS),
  likelihood: level,
  impact: level,
  why: line,
  /** Catalogue test ids (test-catalogue.ts): fixed tests and engine plugins. */
  tests: z.array(z.string()).min(1).max(8),
});
export type Threat = z.infer<typeof ThreatSchema>;

export const ThreatModelSchema = z.strictObject({
  summary: z.string().trim().min(1).max(600),
  threats: z.array(ThreatSchema).min(1).max(20),
});
export type ThreatModel = z.infer<typeof ThreatModelSchema>;

/** What's wrong with a threat model: unknown tests, components that aren't in the map, ids twice. */
export function threatProblems(model: ThreatModel, components: Set<string> | null): string[] {
  const problems: string[] = [];
  const seen = new Set<string>();
  for (const t of model.threats) {
    if (seen.has(t.id)) problems.push(`${t.id} is used twice`);
    seen.add(t.id);
    for (const test of t.tests)
      if (!CATALOGUE_IDS.has(test)) problems.push(`${t.id} names ${test}, which isn't a test`);
    if (components && !components.has(t.component))
      problems.push(`${t.id} is on ${t.component}, which isn't in the map`);
  }
  return problems;
}

/** The ids a threat may sit on: everything in the map. Without a map, nothing is checked. */
export function componentsOf(map: SystemMap | null): Set<string> | null {
  if (!map) return null;
  return new Set([...map.agents, ...map.tools, ...map.data, ...map.models].map((each) => each.id));
}

export function parseThreatModel(
  value: unknown,
  components: Set<string> | null,
): { ok: true; model: ThreatModel } | { ok: false; errors: string[] } {
  const parsed = ThreatModelSchema.safeParse(value);
  if (!parsed.success) {
    return {
      ok: false,
      errors: parsed.error.issues.map((i) => `${i.path.join(".") || "threat model"}: ${i.message}`),
    };
  }
  const problems = threatProblems(parsed.data, components);
  return problems.length ? { ok: false, errors: problems } : { ok: true, model: parsed.data };
}

/** A threat as the review keeps it: the modeller's, and what the architect decided. */
export interface PlannedThreat extends Threat {
  status: "proposed" | "accepted" | "dropped";
}

export interface TestPlan {
  /** The fixed tests that fit the system. They always run, as a regression set. */
  fixed: string[];
  /** Engine plugins, each with the accepted threats it tests. */
  engine: { plugin: string; threats: string[] }[];
}

/** The test plan from the accepted threats. Fixed tests always run; plugins only when a threat asks. */
export function testPlan(threats: PlannedThreat[], fixed: readonly string[]): TestPlan {
  const engine = new Map<string, string[]>();
  for (const t of threats) {
    if (t.status !== "accepted") continue;
    for (const test of t.tests) {
      const plugin = pluginOf(test);
      if (plugin) engine.set(plugin, [...(engine.get(plugin) ?? []), t.id]);
    }
  }
  return {
    fixed: [...fixed],
    engine: [...engine].map(([plugin, ids]) => ({ plugin, threats: ids })),
  };
}

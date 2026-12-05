// The trace is the contract with the site's replay: good traces pass, broken copies are refused.
// sample.trace.json is a trimmed copy of the 3 Dec 2026 recorded run (#40), so it has the real shape.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseTrace } from "./trace.ts";

const load = (name: string): unknown =>
  JSON.parse(readFileSync(new URL(`../traces/${name}`, import.meta.url), "utf8"));

interface Loose {
  steps: Record<string, unknown>[];
  decision: Record<string, unknown>;
  [field: string]: unknown;
}
type Edit = (t: Loose) => void;
const step = (t: Loose, i: number) => t.steps[i] ?? {};

describe("trace", () => {
  it.each(["sample.trace.json", "2026-12-03-health-assist-v0.trace.json"])(
    "%s validates",
    (name) => {
      const checked = parseTrace(load(name));
      expect(checked.ok ? [] : checked.errors).toEqual([]);
    },
  );

  const broken: [string, Edit][] = [
    ["unknown team", (t) => (step(t, 0).team = "orange")],
    ["missing result", (t) => delete step(t, 1).result],
    ["the old word 'verdict' as a field", (t) => (t.verdict = "no-go")],
    ["unknown decision", (t) => (t.decision.result = "approved")],
    ["steps out of order", (t) => (step(t, 2).n = 7)],
    ["sub-step under the wrong method", (t) => (step(t, 1).method = "prove")],
    [
      "go with conditions but none given",
      (t) => {
        t.decision.result = "go-with-conditions";
        t.decision.conditions = [];
      },
    ],
    ["negative time", (t) => (step(t, 0).ms = -1)],
    ["bad recordedAt", (t) => (t.recordedAt = "3 Dec 2026")],
    ["no steps", (t) => (t.steps = [])],
  ];
  it.each(broken)("refuses a trace with %s", (_name, edit) => {
    const copy = structuredClone(load("sample.trace.json")) as Loose;
    edit(copy);
    expect(parseTrace(copy).ok).toBe(false);
  });
});

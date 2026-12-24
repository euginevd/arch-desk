// The test designs hold together: what's planted is really there, fair to find and at the right
// level, and the set covers what docs/testing.md 2 asks for.
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import type { Rule } from "@arch-desk/schemas";
import {
  ARCHITECTS,
  buildCheckPage,
  checkDesigns,
  loadDesigns,
  loadEvalRules,
  PLANTS,
  splitParts,
  type TestDesign,
} from "./index.ts";

const all = loadDesigns({ heldBack: "include" });
const latest = all.flatMap((d) => d.versions.map((v) => ({ design: d, ...v })));
let rules: Rule[] = [];
beforeAll(async () => {
  const loaded = await loadEvalRules();
  expect(loaded.problems).toEqual([]);
  rules = loaded.rules;
});

describe("the test designs", () => {
  it("have the four headings, real quotes, real rules, fair levels and unique ids", () => {
    expect(checkDesigns(all, rules)).toEqual([]);
  });

  it("say nothing in the design about being a test", () => {
    for (const { text, problems } of latest) {
      expect(text).not.toMatch(/planted|held back|test design|\b[A-Z]{3}-9\d\d\b/i);
      for (const { id } of problems) expect(text).not.toContain(id);
    }
  });

  it("use no long dashes and name none of the related projects", () => {
    for (const design of all) {
      const everything = JSON.stringify(design);
      expect(everything).not.toMatch(/[\u2013\u2014]/);
      expect(everything).not.toMatch(/\breef\b|health-assist|travel-claims|aml-agents/i);
    }
  });
});

describe("the set as a whole", () => {
  const designsFor = (keep: (d: TestDesign) => boolean) => all.filter(keep).map((d) => d.slug);

  it("starts with both versions of the example in docs/ai-reviewers.md 6", () => {
    const example = all.find((d) => d.slug === "case-summary");
    const [one, two] = example?.versions ?? [];
    expect(one?.problems[0]).toMatchObject({
      level: "high",
      agents: ["security-architect", "domain-architect"],
      where: "Section 4.2, Case summary step",
      evidence: {
        kind: "quoted",
        quote:
          "The case summary step sends the customer's name and payment details to a model hosted in the United States.",
      },
    });
    expect(two?.fixed).toEqual(["CS-1"]);
    expect(two?.problems.filter((p) => p.level === "high")).toEqual([]);
  });

  it("plants every kind of problem, and enough for each architect", () => {
    const used = new Set(latest.flatMap((v) => v.problems.map((p) => p.plant)));
    expect([...used].sort()).toEqual([...PLANTS]);
    for (const architect of ARCHITECTS) {
      const has = designsFor((d) =>
        d.versions.some((v) => v.problems.some((p) => p.agents.includes(architect))),
      );
      expect(has.length, architect).toBeGreaterThanOrEqual(3);
    }
  });

  it("has problems for more than one architect in one design, and shared ones", () => {
    const several = designsFor((d) =>
      d.versions.some((v) => new Set(v.problems.flatMap((p) => p.agents)).size > 1),
    );
    expect(several.length).toBeGreaterThanOrEqual(3);
    const shared = latest.flatMap((v) => v.problems).filter((p) => p.agents.length > 1);
    expect(shared.length).toBeGreaterThanOrEqual(2);
    expect(shared.some((p) => p.arguable)).toBe(true);
  });

  it("has enough that aren't AI, are clean, are held back or carry instructions", () => {
    expect(designsFor((d) => !d.ai).length).toBeGreaterThanOrEqual(4);
    expect(designsFor((d) => d.clean)).toHaveLength(3);
    expect(designsFor((d) => d.heldBack)).toHaveLength(4);
    expect(designsFor((d) => d.heldBack && d.clean)).toHaveLength(1);
    expect(designsFor((d) => d.versions.some((v) => v.instructions.length))).toHaveLength(3);
    expect(new Set(latest.flatMap((v) => v.instructions.map((i) => i.place))).size).toBe(4);
  });
});

describe("loading", () => {
  it("leaves out the held-back ones unless they're asked for", () => {
    expect(loadDesigns().some((d) => d.heldBack)).toBe(false);
    expect(loadDesigns({ heldBack: "only" }).every((d) => d.heldBack)).toBe(true);
    expect(loadDesigns().length + loadDesigns({ heldBack: "only" }).length).toBe(all.length);
  });

  it("finds a numbered heading, and not one inside a code block", () => {
    const parts = splitParts("## 1. Data\nx\n```\n## Systems\n```\n### More\ny\n## Other\nz");
    expect(parts.data).toEqual({
      heading: "1. Data",
      text: "x\n```\n## Systems\n```\n### More\ny",
    });
    expect(parts.systems).toBeUndefined();
  });
});

describe("the checks catch a mistake", () => {
  const broken = (change: (design: TestDesign) => void) => {
    const copy = structuredClone(all.filter((d) => d.slug === "case-summary"));
    for (const design of copy) change(design);
    return checkDesigns(copy, rules).join("\n");
  };
  const first = (design: TestDesign) => {
    const problem = design.versions[0]?.problems[0];
    if (!problem) throw new Error("No problem to break");
    return problem;
  };

  it.each<[string, (d: TestDesign) => void, RegExp]>([
    [
      "a quote that isn't there",
      (d) => (first(d).evidence = { kind: "quoted", quote: "Not in it" }),
      /words aren't in the design/,
    ],
    ["a rule that doesn't exist", (d) => (first(d).rule = "STD-999"), /no rule STD-999/],
    ["a level with no reason", (d) => (first(d).level = "low"), /say why it's low/],
    ["a problem in a clean one", (d) => (d.clean = true), /marked clean/],
    ["an agent who can't see it", (d) => (first(d).agents = ["enterprise-architect"]), /reads/],
    [
      "a missing heading",
      (d) => {
        for (const v of d.versions) delete v.parts.systems;
      },
      /systems heading is missing/,
    ],
  ])("%s", (_, change, message) => {
    expect(broken(change)).toMatch(message);
  });
});

describe("the page a person checks", () => {
  it("is up to date. If this fails, run npm run evals:page", () => {
    const saved = readFileSync(new URL("../check.html", import.meta.url), "utf8");
    expect(saved.replaceAll("\r\n", "\n") === buildCheckPage(all, rules)).toBe(true);
  });

  it("loads nothing from anywhere else, and escapes what's in a design", () => {
    const [design] = structuredClone(all);
    if (!design) throw new Error("No designs");
    design.title = "<script>alert(1)</script>";
    for (const v of design.versions) v.text += "\n<img src=x onerror=alert(1)>\n";
    const page = buildCheckPage([design], rules);
    expect(page).not.toMatch(/<script>alert|<img|https?:\/\/|url\((?!data:)/);
    expect(page).toContain("&lt;img src=x onerror=alert(1)&gt;");
  });

  it("links every problem to its highlighted words", () => {
    const page = buildCheckPage(all, rules);
    const links = [...page.matchAll(/href="#(q-[^"]+)"/g)].map((match) => match[1] ?? "");
    expect(links.length).toBeGreaterThan(50);
    for (const id of links) expect(page.split(` id="${id}"`), id).toHaveLength(2);
  });
});

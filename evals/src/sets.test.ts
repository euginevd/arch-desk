// The designs judged against an organisation's own rules hold together, without needing its repo.
import { readFileSync } from "node:fs";
import { CHIEF, COMPARISON, type Score } from "@arch-desk/architecture";
import { describe, expect, it } from "vitest";
import { bareRules, checkDesigns, loadSet, setFolder, SETS } from "./index.ts";

describe.each(SETS)("the %s designs", (name) => {
  const { source, designs } = loadSet(name);
  const versions = designs.flatMap((design) => design.versions);

  it("have the four headings, real quotes, fair levels, known rules and unique ids", () => {
    expect(checkDesigns(designs, bareRules(source))).toEqual([]);
  });

  it("break every must rule at least once", () => {
    const broken = new Set(versions.flatMap((v) => v.problems.map((each) => each.rule)));
    expect(source.must.filter((rule) => !broken.has(rule))).toEqual([]);
  });

  it("name no rule and never say they're a test", () => {
    for (const { text } of versions) {
      expect(text).not.toMatch(/planted|held back|test design|\b(PRI|STD|PAT)-\d{3}\b/i);
      expect(text).not.toMatch(/[\u2013\u2014]/);
    }
  });
});

it("Reef's set has one clean design and two with problems for each of its eight blueprints", () => {
  const { designs } = loadSet("reef");
  const kinds = [...new Set(designs.map((design) => design.slug.split("-")[0]))];
  expect(kinds).toHaveLength(8);
  for (const kind of kinds) {
    const three = designs.filter((design) => design.slug.startsWith(`${String(kind)}-`));
    expect(three, kind).toHaveLength(3);
    expect(
      three.filter((design) => design.clean),
      kind,
    ).toHaveLength(1);
  }
});

it("the app's model comparison says what the recorded scores say", () => {
  const scores = JSON.parse(readFileSync(`${setFolder("reef")}scores.json`, "utf8")) as Score[];
  for (const { id, agents } of COMPARISON.models) {
    expect(agents.some((each) => each.name === CHIEF)).toBe(true);
    for (const { name, serious, falseAlarms, followed } of agents) {
      const score = scores.find(
        (each) => each.model === id && each.agent === name && each.designs === COMPARISON.designs,
      );
      expect(score?.all, `${name} on ${id}`).toMatchObject({ serious, falseAlarms, followed });
    }
  }
});

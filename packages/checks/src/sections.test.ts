// A finding opens beside the part of the design it's about.
import { describe, expect, it } from "vitest";
import { designSections, intake, sectionOf } from "./index.ts";

const TEXT = `Draft for review.

# Case summaries

## 1. Summary

Staff read a short summary.

## 4. Data flows

### 4.2 Case summary step

The case summary step sends the customer's name overseas.

\`\`\`
## not a heading
\`\`\`

Systems
-------

The case service.
`;
const { parts } = intake([{ name: "design.md", text: TEXT }]);
const sections = designSections(TEXT, parts);
const worked = { kind: "worked-out" as const, reasoning: "Two facts together." };
const headingOf = (where: string, evidence: Parameters<typeof sectionOf>[1]["evidence"] = worked) =>
  sections.find((each) => each.id === sectionOf(sections, { where, evidence }))?.heading ?? null;

describe("the sections of a design", () => {
  it("holds every word once, in order, and knows which part each is in", () => {
    expect(sections.map(({ id, heading, part }) => [id, heading, part])).toEqual([
      ["s-1", "", null],
      ["s-2", "Case summaries", null],
      ["s-3", "1. Summary", "summary"],
      ["s-4", "4. Data flows", "data"],
      ["s-5", "4.2 Case summary step", "data"],
      ["s-6", "Systems", "systems"],
    ]);
    expect(sections[4]?.text).toContain("## not a heading");
    expect(sections[5]?.text).toBe("The case service.");
  });

  it("starts a new one for each file", () => {
    const files = [
      { name: "design.md", text: "## Summary\n\nRooms." },
      { name: "flow.mmd", text: "flowchart LR\n App --> Database", diagram: true },
    ];
    const { text, parts: found } = intake(files);
    expect(
      designSections(text, found, ["design.md", "flow.mmd"]).map((s) => [s.heading, s.part]),
    ).toEqual([
      ["design.md", null],
      ["Summary", "summary"],
      ["flow.mmd", "diagram"],
    ]);
  });
});

describe("where a finding sits", () => {
  it("goes by its quote, then its section number, then the heading's words", () => {
    const quote = "sends the customer\u2019s name overseas";
    expect(headingOf("Somewhere", { kind: "quoted", quote })).toBe("4.2 Case summary step");
    expect(headingOf("Section 4.2, Case summary step")).toBe("4.2 Case summary step");
    expect(headingOf("Systems, the case service")).toBe("Systems");
    expect(headingOf("The whole design")).toBeNull();
  });
});

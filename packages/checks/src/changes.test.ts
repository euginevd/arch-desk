import { describe, expect, it } from "vitest";
import {
  changesBetween,
  copyOf,
  documentIn,
  lineUp,
  readDesignFile,
  referenceIn,
  sectionSet,
  sectionText,
  templateById,
  wordFile,
} from "./index.ts";

const template = templateById("solution-design");
if (!template) throw new Error("No template");
const design = (words: string, version = "1") =>
  documentIn(template, "AML alert agents", [["Version", version]], words);
const FIRST = design(`## Summary

Agents read each **money laundering** alert. An analyst decides.

- Reads the alert

## Diagram

\`\`\`mermaid
flowchart LR
  A[Alerts] --> B[Agents]
\`\`\`

## Data

| Data | Owner |
| --- | --- |
| Alerts | Head of financial crime |

## Systems

Transaction monitoring, read only.`);
/** What comes back when a copy has been through Word. */
const throughWord = (text: string) =>
  readDesignFile(
    "SD.docx",
    wordFile(
      copyOf(text, {
        ...{ design: "D-0006", name: "AML alert agents", version: 1, status: "Approved" },
        ...{ approvedBy: "Alex Reid, 23 December 2026", conditions: [] },
      }),
    ),
  ).text;

describe("an edited copy", () => {
  it("has no changes when it comes back as it left", () => {
    const back = throughWord(FIRST);
    expect(referenceIn(back)).toEqual({ design: "D-0006", version: 1 });
    expect(lineUp(FIRST, back, FIRST)).toEqual({ text: FIRST, changes: [] });
  });

  it("puts only what changed into the latest version, with the markup it had", () => {
    const back = throughWord(FIRST)
      .replace("A[Alerts]", "A[AML alerts]")
      .replace("- Reads", "- Opens");
    const latest = FIRST.replace("read only", "read only, by service account");
    const { text, changes } = lineUp(FIRST, back, latest);
    expect(changes.map((each) => [each.heading, each.clash])).toEqual([
      ["Summary", false],
      ["Diagram", false],
    ]);
    expect(text).toContain("**money laundering**");
    expect(text).toContain("- Opens the alert");
    expect(text).toMatch(/```mermaid\nflowchart LR\n\s*A\[AML alerts\]/);
    expect(text).toContain("by service account");
    expect(text).not.toContain("Uncontrolled");
  });

  it("says when both changed the same section, and leaves it to a person", () => {
    const back = throughWord(FIRST).replace("read only", "read and write");
    const latest = FIRST.replace("read only", "no access");
    const [change, ...rest] = lineUp(FIRST, back, latest).changes;
    expect(rest).toEqual([]);
    expect(change).toEqual({
      heading: "Systems",
      before: "Transaction monitoring, read only.",
      after: "Transaction monitoring, read and write.",
      now: "Transaction monitoring, no access.",
      clash: true,
    });
  });

  it("puts a new section where they had it, and takes one out", () => {
    const back = throughWord(FIRST)
      .replace("## Diagram", "## Retention\n\nSeven years.\n\n## Diagram")
      .replace(/## Systems[\s\S]*/, "");
    const { text, changes } = lineUp(FIRST, back, FIRST);
    expect(changes.map((each) => [each.heading, each.before, each.after])).toEqual([
      ["Retention", null, "Seven years."],
      ["Systems", "Transaction monitoring, read only.", null],
    ]);
    expect([...text.matchAll(/^## (.*)$/gm)].map((each) => each[1])).toEqual([
      ...["Summary", "Retention", "Diagram", "Data"],
    ]);
  });
});

it("brings back who owns it, from the table at the top", () => {
  const owned = FIRST.replace(/(\| Version \| 1 \|\n)/, "$1| Business owner | Jo Tan |\n");
  const back = throughWord(owned).replace("Jo Tan", "Lee Park");
  const { text, changes } = lineUp(owned, back, owned);
  expect(changes.map((each) => each.heading)).toEqual(["Details"]);
  expect(text).toContain("| Version | 1 |\n| Business owner | Lee Park |");
  expect(text).not.toContain("Jo Tan");
});

it("counts a new address for a link as a change", () => {
  const at = (to: string) => `## Systems\n\nSee [the register](https://${to}.example).`;
  expect(changesBetween(at("old"), at("new"))).toHaveLength(1);
  expect(changesBetween(at("old"), "## Systems\n\nSee the register.")).toEqual([]);
});

it("changes one section and leaves the rest", () => {
  const set = sectionSet(FIRST, "Data", "None.");
  expect(sectionText(set, "Data")).toBe("None.");
  expect(changesBetween(FIRST, set).map((each) => each.heading)).toEqual(["Data"]);
  expect(sectionText(sectionSet(set, "Data", null), "Data")).toBeNull();
});

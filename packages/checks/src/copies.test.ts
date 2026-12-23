import { expect, it } from "vitest";
import {
  copyOf,
  documentIn,
  readDesignFile,
  referenceIn,
  templateById,
  withoutCopyFacts,
  wordFile,
} from "./index.ts";

const template = templateById("solution-design");
if (!template) throw new Error("No template");
const DESIGN = documentIn(
  template,
  "AML agents",
  [
    ["Version", "2"],
    ["Author", "Sam Rivera"],
  ],
  "## Summary\n\nIt sorts alerts.",
);
const FACTS = {
  ...{ design: "D-0008", name: "AML agents", version: 2, status: "Approved with conditions" },
  approvedBy: "Alex Reid, 23 December 2026",
  conditions: ["1. Test recovery (Sam, by 2027-02-01)"],
};

it("says which version a copy is and who approved it, and can be told apart when it's back", () => {
  const copy = copyOf(DESIGN, FACTS);
  expect(copy.match(/\| Version \|/g)).toHaveLength(1);
  expect(copy).toContain("| Approved by | Alex Reid, 23 December 2026 |");
  expect(copy).toContain("| Author | Sam Rivera |");
  expect(referenceIn(copy)).toEqual({ design: "D-0008", version: 2 });
  // Through Word too.
  const word = readDesignFile("SD AML agents v2.docx", wordFile(copy)).text;
  expect(referenceIn(word)).toEqual({ design: "D-0008", version: 2 });
  const back = withoutCopyFacts(word);
  expect(back).not.toMatch(/Uncontrolled|Approved by|D-0008/);
  expect(back).toContain("It sorts alerts.");
});

it("copes with a design in its own layout, and with one that says nothing", () => {
  const copy = copyOf("# Our design\n\nWords.\n\n## Part\n\nMore.", FACTS);
  expect(copy).toMatch(/^# Our design\n\n\| {2}\| {2}\|/);
  expect(referenceIn("# Our design\n\nWords.")).toBeNull();
});

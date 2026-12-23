// Finding a comment's place again: in the same version, a changed one, and when its words have gone.
import { describe, expect, it } from "vitest";
import { type Anchor, designSections, isIn, placeOf } from "./index.ts";

const V1 = `# Alert agents

An agent reads each alert.

## Data

Alerts are kept in **Sydney** for seven years. The S3 bucket is private.

1. Names go to the model.
2. Names are kept.

| Store | Region |
| --- | --- |
| S3 | Sydney |

## Systems

The case system opens a case. The S3 bucket feeds it.
`;
const at = (text: string) => designSections(text, {});
const on = (quote: string | null, over: Partial<Anchor> = {}): Anchor => ({
  ...{ heading: "Data", quote, before: "", after: "" },
  ...over,
});
/** Whether the words are in the first section. */
const first = (text: string, quote: string) =>
  at(text)
    .slice(0, 1)
    .some((section) => isIn(section, on(quote)));
/** The heading it's under, and which time the words come up there. */
const found = (text: string, anchor: Anchor) => {
  const place = placeOf(at(text), anchor);
  const heading = at(text).find((each) => each.id === place.section)?.heading ?? null;
  return { heading, nth: place.nth, changed: place.changed };
};

describe("a comment's place", () => {
  it("is found through markdown's marks, a list's numbers and a table's lines", () => {
    for (const quote of [
      "kept in Sydney for seven years",
      "Names go to the model. Names are kept.",
      "S3 Sydney",
      "Store Region S3",
    ]) {
      expect(found(V1, on(quote)), quote).toEqual({ heading: "Data", nth: 0, changed: false });
    }
  });

  it("is told from the same words nearby by what's around it", () => {
    const second = on("Names", { before: "go to the model.", after: "are kept." });
    expect(found(V1, second)).toEqual({ heading: "Data", nth: 1, changed: false });
    const table = on("Sydney", { before: "Region S3" });
    expect(found(V1, table)).toMatchObject({ nth: 1 });
  });

  it("follows its words when what's around them moves, or the section is renamed", () => {
    const around = { before: "kept in Sydney for seven years. The", after: "is private." };
    const V2 = V1.replace("Alerts are", "Every alert is").replace("## Data", "## Data and storage");
    expect(found(V2, on("S3 bucket", around))).toEqual({
      ...{ heading: "Data and storage", nth: 0, changed: false },
    });
    const long = on("Alerts are kept in Sydney for seven years.");
    const moved = V1.replace("Alerts are kept in **Sydney** for seven years. ", "").concat(
      "\nAlerts are kept in Sydney for seven years.\n",
    );
    expect(found(moved, long)).toEqual({ heading: "Systems", nth: 0, changed: false });
  });

  it("says when its words have gone, and doesn't jump to short ones somewhere else", () => {
    const around = { before: "kept in Sydney for seven years. The", after: "is private." };
    const V2 = V1.replace("The S3 bucket is private.", "Storage is encrypted.").replace(
      "| S3 | Sydney |",
      "| Files | Sydney |",
    );
    expect(found(V2, on("S3 bucket", around))).toEqual({
      ...{ heading: "Data", nth: null, changed: true },
    });
    expect(found("# Another\n\nThe S3 bucket feeds it.", on("S3 bucket", around))).toEqual({
      ...{ heading: null, nth: null, changed: true },
    });
  });

  it("can be a whole section, until its heading goes", () => {
    expect(found(V1, on(null))).toEqual({ heading: "Data", nth: null, changed: false });
    expect(found("# Another", on(null))).toEqual({ heading: null, nth: null, changed: true });
  });

  it("leaves out a drawn diagram, closed or not, and keeps other code", () => {
    const chart = "## Data\n\n```mermaid\nflowchart LR\n  A[Sydney] --> B\n```\n\nIn Sydney.";
    expect(found(chart, on("Sydney"))).toMatchObject({ nth: 0 });
    expect(first(chart, "flowchart")).toBe(false);
    expect(first("## Data\n\n```mermaid\nflowchart LR", "flowchart")).toBe(false);
    expect(first("## Data\n\n```sql\nselect name\n```", "select name")).toBe(true);
    expect(first("## Data\n\n```sql\nselect name\n```", "sql")).toBe(false);
  });
});

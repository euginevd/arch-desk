import { inflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import {
  addedSince,
  covered,
  EVERY_VERSION,
  gapsAgainstOwn,
  intake,
  named,
  outlineOf,
  readDesignFile,
  SECTION_IDS,
  sections,
  steering,
  TEMPLATES,
  type Template,
  templateById,
  templateMark,
  templateOf,
  templateText,
  wordFile,
} from "./index.ts";

const bytes = (text: string) => new TextEncoder().encode(text);
/** The same document by way of each kind of file. */
const both = (text: string) => [
  ["Markdown", readDesignFile("SD.md", bytes(text)).text] as const,
  ["Word", readDesignFile("SD.docx", wordFile(text)).text] as const,
];
/** The template with something in every space there is. */
const fill = (text: string) =>
  text
    .replace(/<!-- (Write|Place): .*? -->/g, "Agents gather the evidence, and an analyst decides.")
    .split("\n")
    .map((line) =>
      /^\|.*\|$/.test(line) && !line.includes("---") && line !== "|  |  |"
        ? line.replace(/\|\s+(?=\|)/g, "| An answer ")
        : line,
    )
    .join("\n");

const design = templateById("solution-design");
if (!design) throw new Error("There is no solution design template");
const blank = templateText(design);

describe("the templates", () => {
  it.each(TEMPLATES.map((each) => [each.name, templateText(each)]))(
    "leaves nothing of an empty %s but its headings",
    (_name, text) => {
      for (const [, read] of both(text)) {
        const left = read
          .split("\n")
          .filter((line) => line && !/^#{1,2} |^<!-- Template:/.test(line));
        expect(left).toEqual([]);
      }
    },
  );

  it.each(both(blank))("finds every section of an empty one missing, from %s", (_kind, text) => {
    const file = { name: "SD.md", text };
    expect(intake([file]).missing).toHaveLength(4);
    expect(covered([file])).toEqual({});
  });

  it.each(both(fill(blank)))("finds every section of a filled one, from %s", (_kind, text) => {
    const file = { name: "SD.md", text };
    expect(intake([file]).missing).toEqual([]);
    expect(Object.keys(covered([file]))).toEqual(SECTION_IDS);
    expect(text).not.toMatch(/Guide:|For example:|Example:|Write it here/);
    expect(steering(text)).toEqual([]);
  });

  it("reads the same tables from Word as from Markdown", () => {
    const tables = both(fill(blank)).map(([, text]) =>
      text.split("\n").filter((line) => line.startsWith("|")),
    );
    expect(tables[0]?.length).toBeGreaterThan(80);
    expect(tables[1]).toEqual(tables[0]);
  });

  it("keeps a half-filled table's questions, so what's missing can be seen", () => {
    const some = blank.replace(
      "| Longest it can be down |  |",
      "| Longest it can be down | 4 hours |",
    );
    for (const [, text] of both(some)) {
      const found = covered([{ name: "SD.md", text }]);
      expect(Object.keys(found)).toEqual(["availability"]);
      expect(found.availability).toContain("| How it's backed up |  |");
    }
  });

  it("has no smaller heading that could stand in for an empty section", () => {
    const names = [...SECTION_IDS, "overview", "purpose", "integrations", "options", "platform"];
    const small = sections(blank).filter(({ level }) => level === 3);
    expect(small.length).toBeGreaterThan(0);
    for (const { heading } of small) expect(named(heading, names)).toBe(0);
  });
});

describe("a template's versions", () => {
  const older: Template = {
    ...design,
    version: "0.9",
    sections: design.sections.filter(({ heading }) => heading !== "Cost"),
  };

  it("are written in a design, and found again", () => {
    expect(templateOf(blank)).toBe(design);
    expect(templateById(design.id, design.version)).toBe(design);
    expect(templateOf("# Mine\n\n## Data\n\nNames.")).toBeNull();
    expect(templateOf(templateText(older))).toBeNull();
    expect(templateById(design.id, "0.9")).toBeUndefined();
  });

  it("are found by the name they had then, so a copy from before a rename still counts", () => {
    const old = templateById("decision-record", "1.0");
    expect(old?.name).toBe("Decision record");
    expect(templateById("decision-record")?.name).toBe("Architecture decision record");
    expect(old && templateOf(templateMark(old))).toBe(old);
  });
  it("have no two the same", () => {
    const names = EVERY_VERSION.map(({ id, version }) => `${id} ${version}`);
    expect(new Set(names).size).toBe(names.length);
  });

  it("decide what a design has to have, and what's new when it moves up", () => {
    expect(outlineOf(older).map(({ id }) => id)).not.toContain("cost");
    expect(outlineOf(design).map(({ id }) => id)).toEqual(SECTION_IDS);
    expect(addedSince(older, design)).toEqual(["Cost"]);
    expect(addedSince(design, design)).toEqual([]);
    expect(gapsAgainstOwn(fill(blank))).toEqual([]);
    expect(gapsAgainstOwn(`${templateMark(design)}\n\n## Summary\n\nIt pays.`)).toHaveLength(9);
  });
});

describe("Word files", () => {
  const word = (text: string) => readDesignFile("SD.docx", wordFile(text)).text;

  it("keeps what someone types after a guide, and leaves other files as they are", () => {
    const guide = design.sections[0]?.guide ?? "";
    expect(word(`## Summary\n\nGuide: ${guide} It pays claims.`)).toBe(
      "## Summary\n\nIt pays claims.",
    );
    const own =
      "## Data\n\nGuide: the style guide is ours.\n\n| a | b |\n| --- | --- |\n|  |  |\n| 1 | 2 |";
    expect(readDesignFile("a.md", bytes("# Mine\n\n\n\n- one\n"))).toMatchObject({
      text: "# Mine\n\n\n\n- one\n",
    });
    expect(word(own)).toContain("Guide: the style guide is ours.");
  });

  it("brings back a title, lists, code and a cell with a bar in it", () => {
    const text = [
      "# Solution design: AML agents",
      "1. First\n2. Second",
      "Between.",
      "1. Again",
      "- A dot",
      "```\na --> b\n```",
      "| Name | Rule |\n| --- | --- |\n| Case system | yes \\| no |",
    ].join("\n\n");
    expect(word(text)).toBe(text);
  });

  it("puts the version, the name and the template's version on each page", () => {
    const file = Buffer.from(wordFile("# Plain"));
    expect(file.equals(Buffer.from(wordFile("# Plain")))).toBe(true);
    const now = wordFile(blank.replace("[name]", "AML & more").replace("| 0.1 |", "| 2.3 |"));
    const parts = unzip(now);
    expect(parts["word/header2.xml"]).toContain("AML &amp; more");
    expect(parts["word/header1.xml"]).toContain(">2.3<");
    expect(parts["word/footer1.xml"]).toContain(`Solution design template v${design.version}`);
  });
});

/** Each XML part of a Word file, by its path. */
function unzip(file: Uint8Array): Record<string, string> {
  const zip = Buffer.from(file);
  const found: Record<string, string> = {};
  for (let at = 0; zip.readUInt32LE(at) === 0x04034b50;) {
    const [packed, name] = [zip.readUInt32LE(at + 18), zip.readUInt16LE(at + 26)];
    const from = at + 30 + name;
    const path = zip.toString("utf8", at + 30, from);
    if (path.endsWith(".xml")) {
      found[path] = inflateRawSync(zip.subarray(from, from + packed)).toString("utf8");
    }
    at = from + packed;
  }
  return found;
}

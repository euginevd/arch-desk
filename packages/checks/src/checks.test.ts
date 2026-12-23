import { deflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { DESIGN_FILE_TYPES, intake, quoteIsIn, readDesignFile, Unreadable } from "./index.ts";

const WHOLE = `# Room bookings

Not an AI system at all.

## 1. Summary

Staff book meeting rooms.

## 2. Diagram

\`\`\`mermaid
flowchart LR
  # Data
  App --> Database
\`\`\`

## 3. Data

Names and room numbers. Internal only.

## 4. Systems it touches

### Calendar

The staff calendar.
`;
const file = (text: string, name = "design.md") => ({ name, text });
const bytes = (text: string) => new TextEncoder().encode(text);

describe("intake", () => {
  it("lets a design through when all four parts are there, with no AI in it", () => {
    const found = intake([file(WHOLE)]);
    expect(found.missing).toEqual([]);
    expect(found.parts.summary).toEqual({
      heading: "1. Summary",
      text: "Staff book meeting rooms.",
    });
    expect(found.parts.diagram?.text).toContain("App --> Database");
    expect(found.parts.data?.text).toBe("Names and room numbers. Internal only.");
    expect(found.parts.systems?.text).toContain("The staff calendar.");
  });

  it.each(["Summary", "Diagram", "Data", "Systems it touches"])(
    "misses %s when it's gone",
    (part) => {
      const without = WHOLE.replace(new RegExp(`## \\d\\. ${part}[\\s\\S]*?(?=\\n## |$)`), "");
      expect(intake([file(without)]).missing).toEqual([part.split(" ")[0]?.toLowerCase()]);
    },
  );

  it("doesn't count a heading with nothing under it", () => {
    const empty = WHOLE.replace(
      "Names and room numbers. Internal only.",
      "<!-- to do -->\n\n### Later",
    );
    expect(intake([file(empty)]).missing).toEqual(["data"]);
  });

  it("reads underlined headings and Windows line ends, and skips headings in code", () => {
    const text =
      "Summary\r\n=======\r\n\r\nWords.\r\n\r\n```\r\n# Data\r\nnot a heading\r\n```\r\n";
    const found = intake([file(text)]);
    expect(found.parts.summary?.text).toContain("Words.");
    expect(found.missing).toEqual(["diagram", "data", "systems"]);
  });

  it("takes the part a heading names best", () => {
    const text = "## Data flow diagram\n\nA to B\n\n## Data handled\n\nNames.\n";
    const found = intake([file(text)]);
    expect(found.parts.diagram?.text).toBe("A to B");
    expect(found.parts.data?.text).toBe("Names.");
  });

  it("takes a diagram file as the diagram, and joins the files up", () => {
    const text = WHOLE.replace(/## 2\. Diagram[\s\S]*?(?=## 3)/, "");
    const drawn = readDesignFile("flow.mmd", bytes("flowchart LR\n  App --> Database"));
    const found = intake([file(text), drawn]);
    expect(found.missing).toEqual([]);
    expect(found.parts.diagram?.heading).toBe("flow.mmd");
    expect(found.text).toContain("<!-- flow.mmd -->");
  });

  it("sends a diagram alone back for the other three", () => {
    const drawn = readDesignFile("flow.mmd", bytes("flowchart LR\n  App --> Database"));
    expect(intake([drawn]).missing).toEqual(["summary", "data", "systems"]);
  });
});

/** The smallest zip that holds one file, as Word would write it. */
function zip(name: string, text: string) {
  const path = Buffer.from(name);
  const packed = deflateRawSync(Buffer.from(text));
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(path.length, 26);
  const entry = Buffer.alloc(46);
  entry.writeUInt32LE(0x02014b50, 0);
  entry.writeUInt16LE(8, 10);
  entry.writeUInt32LE(packed.length, 20);
  entry.writeUInt16LE(path.length, 28);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(30 + path.length + packed.length, 16);
  return Buffer.concat([local, path, packed, entry, path, end]);
}

describe("reading a file", () => {
  it("reads a Word file's headings and words", () => {
    const p = (words: string, style = "") =>
      `<w:p>${style && `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>`}<w:r><w:t>${words}</w:t></w:r></w:p>`;
    const doc = p("Summary", "Heading1") + p("Fish &amp; chips") + p("Data", "Heading2");
    const read = readDesignFile("Design.docx", zip("word/document.xml", doc));
    expect(read.text).toBe("# Summary\n\nFish & chips\n\n## Data");
  });

  const CELLS = `<mxCell id="a" value="&lt;b&gt;App&lt;/b&gt;"/><mxCell id="b" value="Store"/><mxCell id="c" value="saves" source="a" target="b"/>`;
  it.each([
    ["plain", `<mxfile><diagram><mxGraphModel>${CELLS}</mxGraphModel></diagram></mxfile>`],
    [
      "squashed",
      `<mxfile><diagram>${deflateRawSync(encodeURIComponent(CELLS)).toString("base64")}</diagram></mxfile>`,
    ],
  ])("reads a %s draw.io file's boxes and arrows", (_kind, xml) => {
    const read = readDesignFile("flow.drawio", bytes(xml));
    expect(read).toEqual({
      name: "flow.drawio",
      text: "- App\n- Store\n- App -> Store: saves",
      diagram: true,
    });
  });

  it("reads an SVG's words", () => {
    const svg = `<svg><text x="1">App <tspan>server</tspan></text></svg>`;
    expect(readDesignFile("a.svg", bytes(svg)).text).toBe("- App server");
  });

  it.each([
    ["photo.png", Buffer.from([1, 2])],
    ["design.docx", Buffer.from("not a zip")],
    ["design.docx", zip("other.xml", "x")],
    ["design.md", Buffer.from([0xff, 0xfe, 0x00])],
    ["blank.svg", Buffer.from("<svg><path d='M0 0'/></svg>")],
  ])("says so when it can't read %s", (name, content) => {
    expect(() => readDesignFile(name, content)).toThrow(Unreadable);
  });

  it("names the types it takes", () => {
    expect(() => readDesignFile("a.exe", bytes("x"))).toThrow(DESIGN_FILE_TYPES[0]);
  });
});

describe("a quote", () => {
  const design = "The step sends **the customer’s name**\nto a model hosted overseas.";
  it.each([
    ["The step sends the customer's name to a model", true],
    ["“sends the customer’s name to a model hosted overseas.”", true],
    ["The step sends the customer's address to a model", false],
    ["the step sends the customer's name", false],
    ["a model", false],
    ["", false],
  ])("%s: %s", (quote, found) => {
    expect(quoteIsIn(design, quote)).toBe(found);
  });
});

// One server answers everyone, so one strange file can't be allowed to hold it up.
describe("a file made to be slow or huge", () => {
  const bytes = (text: string) => new TextEncoder().encode(text);
  const quickly = (work: () => void) => {
    const start = performance.now();
    try {
      work();
    } catch (error) {
      if (!(error instanceof Unreadable)) throw error;
    }
    expect(performance.now() - start).toBeLessThan(3000);
  };
  const big = 9_000_000;
  const small = 390_000;
  const full = (part: string, size: number) => part.repeat(Math.floor(size / part.length));

  it("is read or turned away in seconds, whatever it repeats", () => {
    for (const [name, part] of [
      ["a.svg", "<text>"],
      ["a.svg", "<text "],
      ["a.svg", "<text>a</text><title>"],
      ["a.svg", "<"],
      ["a.drawio", "<mxCell "],
      ["a.drawio", "<diagram>"],
      ["a.drawio", '<mxCell value="&lt;'],
      ["a.md", "<!--"],
      ["a.md", "# "],
    ] as const) {
      quickly(() => intake([readDesignFile(name, bytes(full(part, big)))]));
    }
  });

  it("has its headings found in seconds too, up to the longest design there can be", () => {
    for (const text of [
      `# Data\n\n${full("<!--", small)}`,
      `# Data ${" ".repeat(small)}x`,
      `# Data ${"#".repeat(small)}x`,
      full("# a\n", small),
      full("###### a\n\n", small),
    ]) {
      quickly(() => intake([readDesignFile("a.md", bytes(text))]));
    }
  });

  it("can't unpack to more than its share, however many pages it has", () => {
    const page = deflateRawSync(Buffer.alloc(9_000_000, "a")).toString("base64");
    const file = bytes(`<mxfile>${`<diagram>${page}</diagram>`.repeat(50)}</mxfile>`);
    expect(() => readDesignFile("bomb.drawio", file)).toThrow(/can't be read/);
  });

  it("is turned away when it's longer than a design can be", () => {
    expect(() => readDesignFile("long.md", bytes("a ".repeat(300_000)))).toThrow(
      /about 200 pages long, and the most is about 133/,
    );
  });
});

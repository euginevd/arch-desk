import { crc32, deflateRawSync } from "node:zlib";
import { labelOf, type Note, noteIn } from "./guide.ts";
import * as look from "./word-look.ts";
import { TEMPLATES } from "./templates.ts";

// Writes Markdown as a Word file: headings, paragraphs, lists, tables, code and a template's notes.
// readDesignFile reads what this writes, so a design can go out as Word, be changed there and come
// back in. How it all looks is in word-look.ts.

const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
const PACKAGE = "http://schemas.openxmlformats.org/package/2006";
const OFFICE = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml";

const { WIDTH } = look;

const escape = (text: string) =>
  text
    // XML can't hold these at all.
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]|\p{Surrogate}/gu, "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");

const run = (words: string, props = "") =>
  words &&
  `<w:r>${props && `<w:rPr>${props}</w:rPr>`}<w:t xml:space="preserve">${escape(words)}</w:t></w:r>`;

/** Bold and code, which are the two marks a design uses inside a line. */
const inline = (words: string) =>
  words
    .split(/(\*\*[^*]+\*\*|`[^`]+`)/)
    .map((part) =>
      part.startsWith("**") && part.length > 4
        ? run(part.slice(2, -2), "<w:b/>")
        : part.startsWith("`") && part.length > 2
          ? run(part.slice(1, -1), '<w:rStyle w:val="CodeWords"/>')
          : run(part),
    )
    .join("");

/** `props` go after the style, and win over it. */
const paragraph = (runs: string, style = "", props = "") =>
  `<w:p>${style && `<w:pPr><w:pStyle w:val="${style}"/>${props}</w:pPr>`}${runs}</w:p>`;

const cells = (line: string) =>
  line
    .trim()
    .replace(/^\||\|$/g, "")
    .split(/(?<!\\)\|/)
    .map((cell) => cell.trim().replaceAll("\\|", "|"));

/** The document's own version is the answer beside this, and the header repeats it. */
const VERSION = "Version";

const cell = (width: number, inside: string, props = "") =>
  `<w:tc><w:tcPr><w:tcW w:w="${String(width)}" w:type="dxa"/>${props}</w:tcPr>${inside}</w:tc>`;

const tableOf = (style: string, widths: readonly number[], rows: readonly string[]) =>
  `<w:tbl><w:tblPr><w:tblStyle w:val="${style}"/><w:tblW w:w="${String(WIDTH)}" w:type="dxa"/><w:tblLayout w:type="fixed"/><w:tblLook w:val="0020" w:firstRow="1" w:lastRow="0" w:firstColumn="0" w:lastColumn="0" w:noHBand="1" w:noVBand="1"/></w:tblPr><w:tblGrid>${widths.map((each) => `<w:gridCol w:w="${String(each)}"/>`).join("")}</w:tblGrid>${rows.join("")}</w:tbl>${paragraph("", "AfterTable")}`;

/** A row is never split over two pages, and has room to write in. */
const tableRow = (inside: string, props = "") =>
  `<w:tr><w:trPr><w:cantSplit/><w:trHeight w:val="${String(look.ROW)}" w:hRule="atLeast"/>${props}</w:trPr>${inside}</w:tr>`;

function table(lines: readonly string[]): string {
  const [head = [], ...rows] = lines
    .filter((line) => !/^\s*\|?[\s:|-]*-[\s:|-]*\|?\s*$/.test(line))
    .map(cells);
  const wide = Math.max(1, head.length, ...rows.map((row) => row.length));
  if (wide === 2 && head.every((words) => !words)) return facts(rows);
  const each = Math.floor(WIDTH / wide);
  const across = (row: readonly string[], write: (words: string) => string) =>
    Array.from({ length: wide }, (_, i) => cell(each, write(row[i] ?? ""))).join("");
  return tableOf(
    "Grid",
    Array.from({ length: wide }, () => each),
    [
      tableRow(
        across(head, (words) => paragraph(inline(words), "TableHead")),
        "<w:tblHeader/>",
      ),
      ...rows.map((row) =>
        tableRow(across(row, (words) => paragraph(inline(words), "TableWords"))),
      ),
    ],
  );
}

/** A table with no names over its columns: questions down the side, and an answer beside each. */
function facts(rows: readonly string[][]): string {
  const [left, right] = [Math.round(WIDTH * 0.38), Math.round(WIDTH * 0.62)];
  return tableOf(
    "Facts",
    [left, right],
    // All the questions stay on one page when they fit.
    rows.map(([question = "", answer = ""], i) =>
      tableRow(
        cell(
          left,
          paragraph(inline(question), "TableHead", i < rows.length - 1 ? "<w:keepNext/>" : ""),
          look.SIDE,
        ) +
          cell(
            right,
            question === VERSION
              ? paragraph(run(answer, '<w:rStyle w:val="DocumentVersion"/>'), "TableWords")
              : paragraph(inline(answer), "TableWords"),
          ),
      ),
    ),
  );
}

/** `more` says another note comes right after it, in the same box. */
function note({ kind, words }: Note, more: boolean): string {
  if (kind === "Place") {
    return `<w:tbl><w:tblPr><w:tblStyle w:val="Place"/><w:tblW w:w="${String(WIDTH)}" w:type="dxa"/><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid><w:gridCol w:w="${String(WIDTH)}"/></w:tblGrid><w:tr><w:trPr><w:cantSplit/><w:trHeight w:val="${String(look.PLACE)}" w:hRule="atLeast"/></w:trPr>${cell(WIDTH, paragraph(run(words), "PlaceWords"), '<w:vAlign w:val="center"/>')}</w:tr></w:tbl>${paragraph("", "AfterTable")}`;
  }
  if (kind === "Write") {
    return paragraph(run(words, `<w:color w:val="${look.INK_2}"/>`), "Normal");
  }
  return paragraph(
    run(`${labelOf(kind)}:`, '<w:rStyle w:val="NoteLabel"/>') + run(` ${words}`),
    kind,
    more ? look.JOINED : "",
  );
}

/**
 * The title. One that starts with a template's name, such as "Solution design: Claims", has that name
 * on a line of its own. Reading it back puts the colon in again.
 */
function title(words: string): string {
  const kind = TEMPLATES.find(({ name }) => words.startsWith(`${name}: `))?.name;
  const name = kind ? words.slice(kind.length + 2) : words;
  return paragraph(
    (kind ? `${run(kind, '<w:rStyle w:val="TitleKind"/>')}<w:r><w:br/></w:r>` : "") +
      run(name, '<w:rStyle w:val="DocumentName"/>'),
    "Heading1",
  );
}

/** A diagram drawn from its Mermaid. The words stay under it, because they're what gets edited. */
export interface DrawnDiagram {
  png: Uint8Array;
  width: number;
  height: number;
}
/** Diagrams by their Mermaid, as it is in the document. */
export type Drawn = ReadonlyMap<string, DrawnDiagram>;
/** Word measures pictures in these: 635 to one of its own points for text. */
const EMU = 635;
/** The document's relationships that aren't pictures. */
const LINKS = 7;

function picture(drawn: DrawnDiagram, at: number): string {
  // As wide as the words at most, and no more than about half a page high.
  const scale = Math.min((WIDTH * EMU) / drawn.width, (7000 * EMU) / drawn.height, 9525);
  return paragraph(
    look.drawing(
      `rId${String(LINKS + at)}`,
      `Diagram ${String(at)}, ${look.DRAWN_FROM_TEXT}`,
      at + 1,
      drawn.width * scale,
      drawn.height * scale,
    ),
  );
}

function body(
  markdown: string,
  drawn: Drawn,
): { xml: string; numbered: number; pictures: Uint8Array[] } {
  const pictures: Uint8Array[] = [];
  const out: string[] = [];
  const lines = markdown.split(/\r?\n/);
  let words: string[] = [];
  let titled = false;
  let numbered = 0;
  const flush = () => {
    if (words.length) out.push(paragraph(inline(words.join(" "))));
    words = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? "";
    const fence = /^\s{0,3}(```+|~~~+)/.exec(line)?.[1];
    if (fence) {
      flush();
      const code: string[] = [];
      for (i++; i < lines.length && !lines[i]?.trim().startsWith(fence); i++) {
        code.push(lines[i] ?? "");
      }
      const made = drawn.get(code.join("\n"));
      if (made) out.push(picture(made, pictures.push(made.png)));
      out.push(...code.map((each) => paragraph(run(each), "Code")));
      continue;
    }
    const heading = /^\s{0,3}(#{1,6})\s+(\S.*)$/.exec(line);
    const [, number, item] = /^\s*(?:[-*+]|(\d+)[.)])\s+(\S.*)$/.exec(line) ?? [];
    const found = noteIn(line);
    if (heading?.[1] && heading[2]) {
      flush();
      const own = heading[2].replace(/[*`]/g, "");
      const level = heading[1].length;
      out.push(
        level === 1 && !titled ? title(own) : paragraph(run(own), `Heading${String(level)}`),
      );
      titled ||= level === 1;
    } else if (found) {
      flush();
      const next = noteIn(lines.slice(i + 1).find((each) => each.trim()) ?? "");
      out.push(note(found, next?.kind === "Guide" || next?.kind === "Example"));
    } else if (/^\s*\|.*\|\s*$/.test(line)) {
      flush();
      const rows: string[] = [];
      for (; /^\s*\|.*\|\s*$/.test(lines[i] ?? ""); i++) rows.push(lines[i] ?? "");
      i--;
      out.push(table(rows));
    } else if (item) {
      flush();
      if (number === undefined) {
        out.push(paragraph(inline(item), "ListBullet"));
      } else {
        // A list that starts again gets numbers of its own.
        if (number === "1" || !numbered) numbered++;
        const own = `<w:numPr><w:ilvl w:val="0"/><w:numId w:val="${String(numbered + 1)}"/></w:numPr>`;
        out.push(paragraph(inline(item), "ListNumber", own));
      }
    } else if (/^\s*<!--.*-->\s*$/.test(line) || !line.trim()) {
      flush();
    } else {
      words.push(line.trim());
    }
  }
  flush();
  return { xml: out.join(""), numbered, pictures };
}

const listOf = (id: number, format: string, text: string) =>
  `<w:abstractNum w:abstractNumId="${String(id)}"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="${format}"/><w:lvlText w:val="${text}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="400" w:hanging="300"/></w:pPr><w:rPr><w:color w:val="${look.TEAL_WORDS}"/></w:rPr></w:lvl></w:abstractNum>`;
/** One list of dots, then one for each numbered list, so each starts at 1. */
const numbering = (numbered: number) =>
  `${HEAD}<w:numbering ${W}>${listOf(0, "bullet", "•")}${listOf(1, "decimal", "%1.")}<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>${Array.from({ length: numbered }, (_, i) => `<w:num w:numId="${String(i + 2)}"><w:abstractNumId w:val="1"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"/></w:lvlOverride></w:num>`).join("")}</w:numbering>`;

const relationships = (...links: [type: string, target: string][]) =>
  `${HEAD}<Relationships xmlns="${PACKAGE}/relationships">${links
    .map(
      ([type, target], i) =>
        `<Relationship Id="rId${String(i + 1)}" Type="${type}" Target="${target}"/>`,
    )
    .join("")}</Relationships>`;
const office = (type: string) => `${OFFICE}/${type}`;

/** The parts of the file that are the same kind of XML, by path. */
const XML_PARTS = {
  "word/document.xml": "document.main",
  "word/styles.xml": "styles",
  "word/numbering.xml": "numbering",
  "word/settings.xml": "settings",
  "word/fontTable.xml": "fontTable",
  "word/header1.xml": "header",
  "word/header2.xml": "header",
  "word/footer1.xml": "footer",
};
const TYPES = `${HEAD}<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="odttf" ContentType="application/vnd.openxmlformats-officedocument.obfuscatedFont"/>${Object.entries(
  XML_PARTS,
)
  .map(([path, type]) => `<Override PartName="/${path}" ContentType="${TYPE}.${type}+xml"/>`)
  .join(
    "",
  )}<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`;

/** What the header and footer say, from the document's own words. */
function about(markdown: string) {
  const heading = /^#\s+(\S.*)$/m.exec(markdown)?.[1]?.replace(/[*`]/g, "").trim() ?? "";
  const kind = TEMPLATES.find(({ name }) => heading.startsWith(`${name}: `))?.name ?? "";
  const name = kind ? heading.slice(kind.length + 2) : heading;
  return {
    heading,
    name: escape(name),
    version: escape(
      new RegExp(`^\\|\\s*${VERSION}\\s*\\|\\s*([^|]*?)\\s*\\|\\s*$`, "m").exec(markdown)?.[1] ??
        "",
    ),
    template: escape(/^<!--\s*Template:\s*(.*?)\s*-->$/m.exec(markdown)?.[1] ?? ""),
  };
}

const mediaOf = (i: number) => `media/diagram${String(i + 1)}.png`;

/**
 * Markdown as the bytes of a .docx, with the company's logo and name at the top of each page. The
 * same words always give the same bytes.
 */
export function wordFile(
  markdown: string,
  drawn: Drawn = new Map(),
  brand: look.Brand = { name: "", logo: null },
): Uint8Array<ArrayBuffer> {
  const { heading, name, version, template } = about(markdown);
  const { xml, numbered, pictures } = body(markdown, drawn);
  const page = `<w:sectPr><w:headerReference w:type="first" r:id="rId5"/><w:headerReference w:type="default" r:id="rId6"/><w:footerReference w:type="first" r:id="rId7"/><w:footerReference w:type="default" r:id="rId7"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1700" w:right="${String(look.MARGIN)}" w:bottom="1300" w:left="${String(look.MARGIN)}" w:header="620" w:footer="560" w:gutter="0"/><w:titlePg/></w:sectPr>`;
  const company = escape(brand.name);
  const { logo } = brand;
  const logoLink = logo ? relationships([office("image"), "media/logo.png"]) : relationships();
  return zip([
    ["[Content_Types].xml", TYPES],
    [
      "_rels/.rels",
      relationships(
        [office("officeDocument"), "word/document.xml"],
        [`${PACKAGE}/relationships/metadata/core-properties`, "docProps/core.xml"],
      ),
    ],
    [
      "docProps/core.xml",
      `${HEAD}<cp:coreProperties xmlns:cp="${PACKAGE}/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${escape(heading)}</dc:title><dc:creator>${company}</dc:creator><dc:language>en-AU</dc:language></cp:coreProperties>`,
    ],
    [
      "word/_rels/document.xml.rels",
      relationships(
        [office("styles"), "styles.xml"],
        [office("numbering"), "numbering.xml"],
        [office("settings"), "settings.xml"],
        [office("fontTable"), "fontTable.xml"],
        [office("header"), "header1.xml"],
        [office("header"), "header2.xml"],
        [office("footer"), "footer1.xml"],
        ...pictures.map((_, i): [string, string] => [office("image"), mediaOf(i)]),
      ),
    ],
    [
      "word/document.xml",
      `${HEAD}<w:document ${W} xmlns:r="${OFFICE}" ${look.DRAWING}><w:body>${xml}${page}</w:body></w:document>`,
    ],
    ["word/styles.xml", look.STYLES],
    ["word/numbering.xml", numbering(numbered)],
    ["word/settings.xml", look.SETTINGS],
    ["word/fontTable.xml", look.FONT_TABLE],
    [
      "word/_rels/fontTable.xml.rels",
      relationships(...look.FONTS.map(({ path }): [string, string] => [office("font"), path])),
    ],
    ["word/header1.xml", look.header({ version, company, logo })],
    ["word/_rels/header1.xml.rels", logoLink],
    ["word/header2.xml", look.header({ version, name, company, logo })],
    ["word/_rels/header2.xml.rels", logoLink],
    ["word/footer1.xml", look.footer(template)],
    ...(logo ? [["word/media/logo.png", logo.png] as const] : []),
    ...pictures.map((png, i): [string, Uint8Array] => [`word/${mediaOf(i)}`, png]),
    ...look.FONTS.map((font): [string, Uint8Array] => [`word/${font.path}`, look.fontBytes(font)]),
  ]);
}

/** 1 January 1980, the first day a zip can hold. */
const ZIP_DAY = 0x0021;

/** These files as one zip. The same files always make the same bytes, so it has no dates. */
export function zip(
  files: readonly (readonly [name: string, content: string | Uint8Array])[],
): Uint8Array<ArrayBuffer> {
  const parts: Buffer[] = [];
  const list: Buffer[] = [];
  let at = 0;
  for (const [name, content] of files) {
    const path = Buffer.from(name);
    const plain = Buffer.from(content);
    const packed = deflateRawSync(plain);
    // The fields both of a file's headers have, from the version it needs to the lengths.
    const fields = Buffer.alloc(26);
    fields.writeUInt16LE(20, 0);
    fields.writeUInt16LE(0x0800, 2);
    fields.writeUInt16LE(8, 4);
    fields.writeUInt16LE(ZIP_DAY, 8);
    fields.writeUInt32LE(crc32(plain), 10);
    fields.writeUInt32LE(packed.length, 14);
    fields.writeUInt32LE(plain.length, 18);
    fields.writeUInt16LE(path.length, 22);
    parts.push(Buffer.from("PK\x03\x04", "latin1"), fields, path, packed);
    const rest = Buffer.alloc(14);
    rest.writeUInt32LE(at, 10);
    list.push(Buffer.from("PK\x01\x02\x14\x00", "latin1"), fields, rest, path);
    at += 30 + path.length + packed.length;
  }
  const index = Buffer.concat(list);
  const end = Buffer.alloc(18);
  end.writeUInt16LE(files.length, 4);
  end.writeUInt16LE(files.length, 6);
  end.writeUInt32LE(index.length, 8);
  end.writeUInt32LE(at, 12);
  return new Uint8Array(Buffer.concat([...parts, index, Buffer.from("PK\x05\x06", "latin1"), end]));
}

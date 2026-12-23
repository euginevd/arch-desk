import { crc32, deflateRawSync } from "node:zlib";
import { guideForWord, guideIn } from "./guide.ts";

// Writes Markdown as a Word file: headings, paragraphs, lists, tables and code. readDesignFile reads
// what this writes, so a design can go out as Word, be changed there and come back in.

const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
const PACKAGE = "http://schemas.openxmlformats.org/package/2006";
const OFFICE = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml";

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

const paragraph = (runs: string, style = "") =>
  `<w:p>${style && `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>`}${runs}</w:p>`;

const cells = (line: string) =>
  line
    .trim()
    .replace(/^\||\|$/g, "")
    .split("|")
    .map((cell) => cell.trim());

function table(lines: readonly string[]): string {
  const rows = lines.filter((line) => !/^\s*\|?[\s:|-]+\|?\s*$/.test(line)).map(cells);
  const wide = Math.max(1, ...rows.map((row) => row.length));
  const body = rows.map((row, r) => {
    const across = Array.from({ length: wide }, (_, i) => {
      const words = row[i] ?? "";
      return `<w:tc><w:tcPr><w:tcW w:w="0" w:type="auto"/></w:tcPr>${paragraph(r === 0 ? run(words, "<w:b/>") : inline(words))}</w:tc>`;
    });
    return `<w:tr>${across.join("")}</w:tr>`;
  });
  const grid = '<w:gridCol w:w="1800"/>'.repeat(wide);
  // Word needs a paragraph after a table that ends the document.
  return `<w:tbl><w:tblPr><w:tblStyle w:val="Grid"/><w:tblW w:w="5000" w:type="pct"/></w:tblPr><w:tblGrid>${grid}</w:tblGrid>${body.join("")}</w:tbl>${paragraph("")}`;
}

function body(markdown: string): string {
  const out: string[] = [];
  const lines = markdown.split(/\r?\n/);
  let words: string[] = [];
  const flush = () => {
    if (words.length) out.push(paragraph(inline(words.join(" "))));
    words = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? "";
    const fence = /^\s{0,3}(```+|~~~+)/.exec(line)?.[1];
    if (fence) {
      flush();
      for (i++; i < lines.length && !lines[i]?.trim().startsWith(fence); i++) {
        out.push(paragraph(run(lines[i] ?? ""), "Code"));
      }
      continue;
    }
    const heading = /^\s{0,3}(#{1,6})\s+(\S.*)$/.exec(line);
    const item = /^\s*(?:[-*+]|\d+[.)])\s+(\S.*)$/.exec(line)?.[1];
    const guide = guideIn(line);
    if (heading?.[1] && heading[2]) {
      flush();
      out.push(
        paragraph(run(heading[2].replace(/[*`]/g, "")), `Heading${String(heading[1].length)}`),
      );
    } else if (guide !== null) {
      flush();
      out.push(paragraph(run(guideForWord(guide), '<w:i/><w:color w:val="5B6664"/>')));
    } else if (/^\s*\|.*\|\s*$/.test(line)) {
      flush();
      const rows: string[] = [];
      for (; /^\s*\|.*\|\s*$/.test(lines[i] ?? ""); i++) rows.push(lines[i] ?? "");
      i--;
      out.push(table(rows));
    } else if (item) {
      flush();
      out.push(paragraph(inline(item), "ListBullet"));
    } else if (/^\s*<!--.*-->\s*$/.test(line) || !line.trim()) {
      flush();
    } else {
      words.push(line.trim());
    }
  }
  flush();
  return out.join("");
}

const headingStyle = (level: number) => {
  const size = [40, 28, 24, 22, 22, 22][level - 1] ?? 22;
  return `<w:style w:type="paragraph" w:styleId="Heading${String(level)}"><w:name w:val="heading ${String(level)}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="${level === 1 ? "0" : "320"}" w:after="100"/><w:outlineLvl w:val="${String(level - 1)}"/></w:pPr><w:rPr><w:b/><w:sz w:val="${String(size)}"/></w:rPr></w:style>`;
};
const border = ["top", "left", "bottom", "right", "insideH", "insideV"]
  .map((side) => `<w:${side} w:val="single" w:sz="4" w:space="0" w:color="C9D1CF"/>`)
  .join("");

const STYLES = `${HEAD}<w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="22"/><w:lang w:val="en-AU"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>${[1, 2, 3, 4, 5, 6].map(headingStyle).join("")}<w:style w:type="paragraph" w:styleId="ListBullet"><w:name w:val="List Bullet"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:numPr><w:numId w:val="1"/></w:numPr><w:spacing w:after="60"/></w:pPr></w:style><w:style w:type="paragraph" w:customStyle="1" w:styleId="Code"><w:name w:val="Code"/><w:basedOn w:val="Normal"/><w:pPr><w:shd w:val="clear" w:color="auto" w:fill="F2F5F4"/><w:spacing w:after="0"/></w:pPr><w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/><w:sz w:val="19"/></w:rPr></w:style><w:style w:type="character" w:customStyle="1" w:styleId="CodeWords"><w:name w:val="Code words"/><w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/></w:rPr></w:style><w:style w:type="table" w:customStyle="1" w:styleId="Grid"><w:name w:val="Grid"/><w:tblPr><w:tblBorders>${border}</w:tblBorders><w:tblCellMar><w:left w:w="100" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style></w:styles>`;

const NUMBERING = `${HEAD}<w:numbering ${W}><w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="500" w:hanging="260"/></w:pPr></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>`;

const part = (path: string, type: string) =>
  `<Override PartName="/${path}" ContentType="${TYPE}.${type}+xml"/>`;
const TYPES = `${HEAD}<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${part("word/document.xml", "document.main")}${part("word/styles.xml", "styles")}${part("word/numbering.xml", "numbering")}</Types>`;
const relationships = (...links: [type: string, target: string][]) =>
  `${HEAD}<Relationships xmlns="${PACKAGE}/relationships">${links
    .map(
      ([type, target], i) =>
        `<Relationship Id="rId${String(i + 1)}" Type="${OFFICE}/${type}" Target="${target}"/>`,
    )
    .join("")}</Relationships>`;

/** Markdown as the bytes of a .docx. The same words always give the same bytes. */
export function wordFile(markdown: string): Uint8Array<ArrayBuffer> {
  const page =
    '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1300" w:right="1300" w:bottom="1300" w:left="1300" w:header="700" w:footer="700" w:gutter="0"/></w:sectPr>';
  return zip([
    ["[Content_Types].xml", TYPES],
    ["_rels/.rels", relationships(["officeDocument", "word/document.xml"])],
    [
      "word/_rels/document.xml.rels",
      relationships(["styles", "styles.xml"], ["numbering", "numbering.xml"]),
    ],
    [
      "word/document.xml",
      `${HEAD}<w:document ${W}><w:body>${body(markdown)}${page}</w:body></w:document>`,
    ],
    ["word/styles.xml", STYLES],
    ["word/numbering.xml", NUMBERING],
  ]);
}

/** 1 January 1980, the first day a zip can hold. */
const ZIP_DAY = 0x0021;

function zip(files: readonly (readonly [name: string, text: string])[]): Uint8Array<ArrayBuffer> {
  const parts: Buffer[] = [];
  const list: Buffer[] = [];
  let at = 0;
  for (const [name, text] of files) {
    const path = Buffer.from(name);
    const plain = Buffer.from(text);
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

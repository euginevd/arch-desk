import { inflateRawSync } from "node:zlib";
import { guideFromWord } from "./guide.ts";
import type { DesignFile } from "./intake.ts";
import { checkFile, Unreadable } from "./file-safety.ts";
import { between, without } from "./scan.ts";
import { noteFromWord, withoutTemplate } from "./unfilled.ts";
import { partsOf } from "./zip.ts";

// Turns an uploaded file into text. Everything in it is data from outside, so sizes are capped,
// nothing in it runs, and nothing it links to is fetched.

/** What a design can be sent in as. A PDF is read by pdf.ts. */
export const DESIGN_FILE_TYPES = [
  ".pdf",
  ".docx",
  ".md",
  ".txt",
  ".mmd",
  ".drawio",
  ".svg",
  ".png",
  ".jpg",
  ".jpeg",
] as const;
export const DESIGN_LIMITS = { files: 20, bytes: 10_000_000, text: 400_000 } as const;

/** The most any one file may unpack to, all its pages together. */
const UNPACKED = 20_000_000;

export { Unreadable, Unsafe } from "./file-safety.ts";

const decode = (bytes: Uint8Array, name: string) => {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes).replaceAll("\0", "");
  } catch {
    throw new Unreadable(`${name} isn't plain text. Save it as UTF-8 and send it again.`);
  }
};

/** How long a document is, and the most that fits. A page of a design is about 3,000 characters. */
export function tooLong(what: string, length: number): string {
  const pages = (of: number) => String(Math.round(of / 3000));
  return `${what} is about ${pages(length)} pages long, and the most is about ${pages(DESIGN_LIMITS.text)}. Leave out what isn't about the design, such as test results or minutes, and send it again.`;
}

export function readDesignFile(name: string, bytes: Uint8Array): DesignFile {
  checkFile(name, bytes);
  const found = read(name, bytes);
  // Half a character, or none, can't be stored. A file can spell either one out.
  const file = {
    ...found,
    text: found.text.replaceAll("\0", "").replace(/\p{Surrogate}/gu, "\ufffd"),
  };
  if (file.text.length > DESIGN_LIMITS.text) {
    throw new Unreadable(tooLong(name, file.text.length));
  }
  return file;
}

function read(name: string, bytes: Uint8Array): DesignFile {
  const type = /\.[a-z]+$/.exec(name.toLowerCase())?.[0] ?? "";
  switch (type) {
    case ".md":
    case ".txt":
      return { name, text: withoutTemplate(decode(bytes, name)) };
    case ".docx":
      return { name, ...wordText(bytes, name) };
    case ".mmd":
      return { name, text: decode(bytes, name), diagram: true };
    case ".drawio":
      return { name, text: drawioText(decode(bytes, name), name), diagram: true };
    case ".svg":
      return { name, ...svgText(decode(bytes, name), name), diagram: true };
    // It has no words to read. Someone has to look at it, or ask Desk to.
    case ".png":
    case ".jpg":
    case ".jpeg":
      return { name, text: "", pictures: true };
    default:
      throw new Unreadable(
        `${name} can't be read. Send a design as ${DESIGN_FILE_TYPES.slice(0, 4).join(", ")}, or a diagram as ${DESIGN_FILE_TYPES.slice(4).join(", ")}.`,
      );
  }
}

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};
const unescape = (text: string) =>
  text.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|\w{2,6});/gi, (whole, code: string) => {
    if (!code.startsWith("#")) return ENTITIES[code] ?? whole;
    const point = /^#x/i.test(code) ? parseInt(code.slice(2), 16) : Number(code.slice(1));
    return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : "";
  });
const untag = (html: string) =>
  unescape(unescape(html).replace(/<[^<>]*>/g, " "))
    .replace(/\s+/g, " ")
    .trim();

const inWord = (xml: string) =>
  unescape(
    ["instrText", "delText"]
      .reduce((text, tag) => without(text, `<w:${tag}`, `</w:${tag}>`), xml)
      .replace(/<w:(tab|br)\b[^<>]*>/g, " ")
      .replace(/<\/w:tc>/g, " | ")
      .replace(/<[^<>]*>/g, ""),
  ).trim();

/** Whether a run is set to be hidden, or is too small for anyone to read. */
function isBuried(run: string): boolean {
  if (/<w:vanish(?:\s+w:val="(?:1|true|on)")?\s*\/>/.test(run)) return true;
  // Sizes are in half points.
  const size = /<w:sz\b[^<>]*\bw:val="(\d+)"/.exec(run)?.[1];
  return size !== undefined && Number(size) <= 4;
}
/** Near enough to white. On a dark cell that does show, so this only says where to look. */
function isWhite(run: string): boolean {
  const colour = /<w:color\b[^<>]*\bw:val="([0-9A-Fa-f]{6})"/.exec(run)?.[1];
  return colour !== undefined && /^(?:[EF][0-9A-F]){3}$/i.test(colour);
}

/** A Word file is a zip. This finds its words, and what its headers, footers and details say. */
function wordText(
  bytes: Uint8Array,
  name: string,
): Pick<DesignFile, "text" | "unseen" | "buried" | "edges"> {
  const broken = () => new Unreadable(`${name} isn't a Word file that can be read.`);
  const parts = partsOf(bytes) ?? [];
  const open = (test: RegExp, most = UNPACKED) => {
    try {
      return parts
        .filter((part) => test.test(part.name))
        .map((part) => part.open(most).toString("utf8"));
    } catch {
      throw broken();
    }
  };
  const [xml] = open(/^word\/document\.xml$/);
  if (xml === undefined) throw broken();
  const runs = (test: (run: string) => boolean) =>
    xml.split("</w:p>").flatMap((paragraph) => {
      const words = paragraph.split("</w:r>").filter(test).map(inWord).join("");
      return words.trim() ? [words] : [];
    });
  // What a picture says for people who can't see it. Word shows it to nobody else.
  const pictures = [...xml.matchAll(/<wp:docPr\b[^<>]*>/g)]
    .map(([tag]) => unescape(attribute(tag, "descr")))
    .filter(Boolean);
  const buried = runs(isBuried);
  const comments = open(/^word\/comments\w*\.xml$/, 2_000_000)
    .flatMap((each) => each.split("</w:p>"))
    .map(inWord)
    .filter(Boolean);
  const unseen = [...buried, ...runs(isWhite), ...pictures, ...comments];
  const edges = [
    ...open(/^word\/(?:header|footer)\d*\.xml$/, 2_000_000).flatMap((each) =>
      each.split("</w:p>").map(inWord),
    ),
    // A sensitivity label, and what's typed in the file's own details.
    ...open(/^docProps\/custom\.xml$/, 2_000_000).flatMap((each) =>
      between(each, ["property"]).map(untag),
    ),
    ...open(/^docProps\/core\.xml$/, 2_000_000).flatMap((each) =>
      between(each, ["cp:category", "cp:keywords", "dc:subject", "cp:contentStatus"]).map(untag),
    ),
  ].filter(Boolean);
  const said = ["instrText", "delText"].reduce(
    (text, tag) => without(text, `<w:${tag}`, `</w:${tag}>`),
    xml,
  );
  return { text: withoutTemplate(wordBlocks(said)), unseen, buried, edges };
}

interface WordBlock {
  words: string;
  kind: "words" | "code" | "list" | "numbered";
}

const wordsIn = (xml: string) =>
  unescape(xml.replace(/<w:(tab|br)\b[^<>]*>/g, " ").replace(/<[^<>]*>/g, "")).trim();

function wordParagraphs(xml: string): WordBlock[] {
  return xml
    .split("</w:p>")
    .flatMap((paragraph): WordBlock[] => {
      const style = /<w:pStyle w:val="([^"]*)"/.exec(paragraph)?.[1] ?? "";
      const level = /^Heading([1-6])$/.exec(style)?.[1];
      if (level) {
        // A title over two lines, such as "Solution design" above the name.
        const words = paragraph
          .split(/<w:br\b[^<>]*>/)
          .map(wordsIn)
          .filter(Boolean)
          .join(": ");
        return [{ words: words && `${"#".repeat(Number(level))} ${words}`, kind: "words" }];
      }
      const words = wordsIn(paragraph);
      if (!words) return [];
      if (style === "Code") return [{ words, kind: "code" }];
      if (style === "ListNumber") return [{ words, kind: "numbered" }];
      if (style.startsWith("List")) return [{ words: `- ${words}`, kind: "list" }];
      return (noteFromWord(words) ?? [guideFromWord(words)]).map((each) => ({
        words: each,
        kind: "words",
      }));
    })
    .filter(({ words }) => words);
}

/** A table as Markdown. One that only lays out the page is read as the paragraphs in it. */
function wordTable(xml: string): WordBlock[] {
  const rows = xml
    .split("</w:tr>")
    .slice(0, -1)
    .map((row) =>
      row
        .split("</w:tc>")
        .slice(0, -1)
        .map((cell) =>
          cell.split("</w:p>").map(wordsIn).filter(Boolean).join(" ").replaceAll("|", "\\|"),
        ),
    );
  const wide = rows.reduce((most, row) => Math.max(most, row.length), 0);
  const nested = xml.indexOf("<w:tbl>", 1) > 0;
  if (wide < 2 || nested || /<w:pStyle w:val="Heading[1-6]"/.test(xml)) return wordParagraphs(xml);
  const line = (cells: readonly string[]) =>
    `| ${Array.from({ length: wide }, (_, i) => cells[i] ?? "").join(" | ")} |`;
  // In our own tables of questions, the first row is a question and not the column names.
  const facts = xml.includes('<w:tblStyle w:val="Facts"/>');
  const [head = [], ...rest] = facts ? [[], ...rows] : rows;
  const divider = line(Array.from({ length: wide }, () => "---"));
  return [{ words: [line(head), divider, ...rest.map(line)].join("\n"), kind: "words" }];
}

const DIAGRAM =
  /^\s*(?:(?:flowchart|graph)\s+(?:LR|RL|TD|TB|BT)|sequenceDiagram|erDiagram|stateDiagram\S*|C4[A-Z]\w+)\s*(?:\n|$)/;
function wordBlocks(xml: string): string {
  const blocks: WordBlock[] = [];
  let depth = 0;
  let from = 0;
  // Only the outermost tables are cut out. One inside another goes with it.
  for (const tag of xml.matchAll(/<(\/?)w:tbl>/g)) {
    if (!tag[1] && depth++ === 0) {
      blocks.push(...wordParagraphs(xml.slice(from, tag.index)));
      from = tag.index;
    } else if (tag[1] && depth > 0 && --depth === 0) {
      blocks.push(...wordTable(xml.slice(from, tag.index)));
      from = tag.index + tag[0].length;
    }
  }
  blocks.push(...wordParagraphs(xml.slice(from)));
  // Lines of code go back in one block, and a list's lines stay together.
  let number = 0;
  return blocks
    .map(({ words, kind }, i) => {
      number = kind === "numbered" ? number + 1 : 0;
      const [first, last] = [blocks[i - 1]?.kind !== kind, blocks[i + 1]?.kind !== kind];
      if (kind === "words") return `${words}\n\n`;
      if (kind === "numbered") return `${String(number)}. ${words}\n${last ? "\n" : ""}`;
      if (kind === "list") return `${words}\n${last ? "\n" : ""}`;
      // Word keeps a diagram's text, but not that it's a diagram.
      const open = DIAGRAM.test(words) ? "```mermaid\n" : "```\n";
      return `${first ? open : ""}${words}\n${last ? "```\n\n" : ""}`;
    })
    .join("")
    .trim();
}

const attribute = (tag: string, name: string) =>
  new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1] ?? "";

/** A draw.io file as lines: each box by its words, and each arrow as "from to to". */
function drawioText(xml: string, name: string): string {
  // A page can be squashed: base64 of deflated, URL-encoded XML.
  let room = UNPACKED;
  const pages = [...xml.matchAll(/<diagram\b[^<>]*>([^<]+)<\/diagram>/g)].map(([, packed = ""]) => {
    try {
      const open = inflateRawSync(Buffer.from(packed.trim(), "base64"), {
        maxOutputLength: Math.max(1, room),
      });
      room -= open.length;
      return decodeURIComponent(open.toString("latin1"));
    } catch {
      throw new Unreadable(`${name} has a page that can't be read. Save it uncompressed.`);
    }
  });
  const cells = [
    ...(pages.join("\n") + xml).matchAll(/<(?:mxCell|object|UserObject)\b[^<>]*>/g),
  ].map(([tag]) => ({
    id: attribute(tag, "id"),
    label: untag(attribute(tag, "value") || attribute(tag, "label")),
    from: attribute(tag, "source"),
    to: attribute(tag, "target"),
  }));
  const named = new Map(cells.map((cell) => [cell.id, cell.label]));
  const lines = cells.flatMap(({ label, from, to }) => {
    if (!from && !to) return label ? [`- ${label}`] : [];
    const arrow = `${named.get(from) || "something unnamed"} -> ${named.get(to) || "something unnamed"}`;
    return [`- ${arrow}${label ? `: ${label}` : ""}`];
  });
  if (!lines.length) throw new Unreadable(`${name} has no boxes or arrows that can be read.`);
  return lines.join("\n");
}

/** Set so nobody looking at the picture sees it: see-through, switched off, or a speck. */
const SEE_THROUGH =
  /\b(?:fill-|stroke-)?opacity\s*[=:]\s*["']?\s*(?:0(?:\.0\d*)?|\.0\d*)\s*["';]|\bvisibility\s*[=:]\s*["']?\s*hidden|\bdisplay\s*[=:]\s*["']?\s*none|\bfill\s*[=:]\s*["']?\s*(?:none|transparent)\b|\bfont-size\s*[=:]\s*["']?\s*(?:[01](?:\.\d+)?|\.\d+)(?:px|pt)?\s*["';]/i;
/** An SVG's words. Its lines and shapes don't say what connects to what, so only words count. */
function svgText(xml: string, name: string): Pick<DesignFile, "text" | "unseen" | "buried"> {
  const lines = between(xml, ["text", "title", "desc"]).map(untag).filter(Boolean);
  if (!lines.length) {
    throw new Unreadable(`${name} has no words in it. Send the diagram with its text as text.`);
  }
  const buried = [...xml.matchAll(/<(?:text|tspan)\b[^<>]*>(?=([^<]{0,2000}))/g)]
    .filter(([tag]) => SEE_THROUGH.test(tag))
    .map(([, words = ""]) => untag(words))
    .filter(Boolean);
  return { text: lines.map((line) => `- ${line}`).join("\n"), unseen: buried, buried };
}

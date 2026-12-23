import { inflateRawSync } from "node:zlib";
import { guideFromWord } from "./guide.ts";
import type { DesignFile } from "./intake.ts";
import { checkFile, Unreadable } from "./file-safety.ts";
import { between, without } from "./scan.ts";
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

export function readDesignFile(name: string, bytes: Uint8Array): DesignFile {
  checkFile(name, bytes);
  const found = read(name, bytes);
  // Half a character, or none, can't be stored. A file can spell either one out.
  const file = {
    ...found,
    text: found.text.replaceAll("\0", "").replace(/\p{Surrogate}/gu, "\ufffd"),
  };
  if (file.text.length > DESIGN_LIMITS.text) {
    throw new Unreadable(
      `${name} is too long to review as one design. Send only the design itself.`,
    );
  }
  return file;
}

function read(name: string, bytes: Uint8Array): DesignFile {
  const type = /\.[a-z]+$/.exec(name.toLowerCase())?.[0] ?? "";
  switch (type) {
    case ".md":
    case ".txt":
      return { name, text: decode(bytes, name) };
    case ".docx":
      return { name, ...wordText(bytes, name) };
    case ".mmd":
      return { name, text: decode(bytes, name), diagram: true };
    case ".drawio":
      return { name, text: drawioText(decode(bytes, name), name), diagram: true };
    case ".svg":
      return { name, text: svgText(decode(bytes, name), name), diagram: true };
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
  const unseen = [...buried, ...runs(isWhite), ...pictures];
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
  const blocks = xml
    .split("</w:p>")
    .map((paragraph) => {
      const words = inWord(paragraph);
      const style = /<w:pStyle w:val="([^"]*)"/.exec(paragraph)?.[1] ?? "";
      const level = /^Heading([1-6])$/.exec(style)?.[1];
      if (!words) return { words, kind: "words" };
      if (style === "Code") return { words, kind: "code" };
      if (style.startsWith("List")) return { words: `- ${words}`, kind: "list" };
      return {
        words: level ? `${"#".repeat(Number(level))} ${words}` : guideFromWord(words),
        kind: "words",
      };
    })
    .filter(({ words }) => words);
  // Lines of code go back in one block, and a list's lines stay together.
  const text = blocks
    .map(({ words, kind }, i) => {
      const [first, last] = [blocks[i - 1]?.kind !== kind, blocks[i + 1]?.kind !== kind];
      if (kind === "words") return `${words}\n\n`;
      if (kind === "list") return `${words}\n${last ? "\n" : ""}`;
      return `${first ? "```\n" : ""}${words}\n${last ? "```\n\n" : ""}`;
    })
    .join("")
    .trim();
  return { text, unseen, buried, edges };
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

/** An SVG's words. Its lines and shapes don't say what connects to what, so only words count. */
function svgText(xml: string, name: string): string {
  const lines = between(xml, ["text", "title", "desc"]).map(untag).filter(Boolean);
  if (!lines.length) {
    throw new Unreadable(`${name} has no words in it. Send the diagram with its text as text.`);
  }
  return lines.map((line) => `- ${line}`).join("\n");
}

import { type Part, partsOf } from "./zip.ts";

// Looks at a file before anything reads it: is it what its name says, and does it hold something that
// could run, or fetch something, when a person opens it? It isn't a virus scanner, and doesn't
// say it is. PDFs get a closer look as they're read (pdf-words.ts).

/** The file can't be read, in words for the person who sent it. */
export class Unreadable extends Error {}
/** The file could do harm, or isn't what it says it is. */
export class Unsafe extends Unreadable {}

/** The most a Word file's parts may unpack to, all together. */
const UNPACKED = 100_000_000;
const PARTS = 5000;

const starts = (bytes: Uint8Array, ...with_: number[]) =>
  with_.every((each, i) => bytes[i] === each);
const ascii = (bytes: Uint8Array, most: number) =>
  Buffer.from(bytes.subarray(0, most)).toString("latin1");

function kindOf(
  bytes: Uint8Array,
): "png" | "jpeg" | "pdf" | "zip" | "old-office" | "program" | "text" {
  if (ascii(bytes, 1024).includes("%PDF-")) return "pdf";
  if (starts(bytes, 0x50, 0x4b, 0x03, 0x04)) return "zip";
  if (starts(bytes, 0xd0, 0xcf, 0x11, 0xe0)) return "old-office";
  if (starts(bytes, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "png";
  if (starts(bytes, 0xff, 0xd8, 0xff)) return "jpeg";
  // Text has no zero bytes. Programs, pictures and most other files do.
  if (starts(bytes, 0x4d, 0x5a) || starts(bytes, 0x7f, 0x45, 0x4c, 0x46)) return "program";
  return bytes.subarray(0, 8000).includes(0) ? "program" : "text";
}

const RUNS = /\.(?:exe|dll|scr|com|bat|cmd|ps1|vbs|vbe|jse?|wsf|hta|msi|lnk|jar)\0/i;

function checkWord(name: string, bytes: Uint8Array) {
  const parts = partsOf(bytes);
  const has = (test: (part: Part) => boolean) => parts?.some(test) ?? false;
  if (!parts || !has((part) => part.name === "word/document.xml")) {
    throw new Unsafe(`${name} isn't a Word file, whatever its name says. Save it from Word again.`);
  }
  if (parts.length > PARTS || parts.reduce((sum, part) => sum + part.size, 0) > UNPACKED) {
    throw new Unsafe(
      `${name} unpacks to far more than a document should. Save it again without its largest pictures.`,
    );
  }
  if (has((part) => /vbaProject|vbaData|\/activeX\//i.test(part.name))) {
    throw new Unsafe(
      `${name} has a macro in it. Save it as an ordinary Word document (.docx), without macros.`,
    );
  }
  try {
    const body = parts.find((part) => part.name === "word/document.xml");
    // A field that starts another program. Word asks first, and people click yes.
    if (
      body &&
      /\bDDE(?:AUTO)?\b/.test(
        body
          .open(20_000_000)
          .toString("utf8")
          .match(/<w:instrText\b[^<>]*>[^<]*/g)
          ?.join() ?? "",
      )
    ) {
      throw new Unsafe(
        `${name} has a field that starts another program. Take it out and save it again.`,
      );
    }
    for (const part of parts) {
      if (part.name.endsWith(".rels")) {
        const links =
          part
            .open(2_000_000)
            .toString("utf8")
            .match(/<Relationship\b[^<>]*>/g) ?? [];
        // A link someone clicks is fine. Anything else is fetched as soon as the file opens.
        if (
          links.some((link) => /TargetMode="External"/i.test(link) && !/\/hyperlink"/i.test(link))
        ) {
          throw new Unsafe(
            `${name} fetches something from outside when it's opened, such as its template or a linked picture. Save a copy with everything inside it.`,
          );
        }
      }
      if (/\/embeddings\/.*\.bin$/i.test(part.name)) {
        const inside = part.open(20_000_000).toString("latin1");
        if (RUNS.test(inside))
          throw new Unsafe(
            `${name} has a program packed inside it. Take it out and save it again.`,
          );
      }
    }
  } catch (error) {
    if (error instanceof Unreadable) throw error;
    throw new Unreadable(`${name} isn't a Word file that can be read.`);
  }
}

function checkPicture(name: string, bytes: Uint8Array) {
  const xml = Buffer.from(bytes).toString("utf8");
  if (
    /<script\b|\son[a-z]{3,20}\s*=\s*["']|(?:href|src)\s*=\s*["']\s*(?:javascript|data:text\/html)/i.test(
      xml,
    )
  ) {
    throw new Unsafe(`${name} has a script in it. Export the diagram again without one.`);
  }
  if (/<(?:iframe|object|embed|html|meta|form)\b/i.test(xml)) {
    throw new Unsafe(`${name} has a web page in it, not only a diagram. Export the diagram again.`);
  }
  // A link someone clicks is fine. A picture, a style or a shape from elsewhere is fetched on sight.
  if (
    /<(?:image|use|feImage|link)\b[^<>]*\bhref\s*=\s*["']\s*(?:https?:)?\/\//i.test(xml) ||
    /(?:url\(|@import)\s*["']?\s*(?:https?:)?\/\//i.test(xml)
  ) {
    throw new Unsafe(
      `${name} fetches something from outside when it's shown. Export it with everything inside it.`,
    );
  }
  if (/<!ENTITY\b/i.test(xml)) {
    throw new Unsafe(
      `${name} defines its own shorthand, which can be used to read other files. Export the diagram again.`,
    );
  }
}

/** Throws in plain words when a file shouldn't be opened. */
export function checkFile(name: string, bytes: Uint8Array): void {
  // Characters that don't show can make a program's name look like a document's.
  if (/[\p{Cc}\p{Cf}]/u.test(name)) {
    throw new Unsafe(
      "That file's name has characters that don't show. Rename it and send it again.",
    );
  }
  if (!bytes.length) throw new Unreadable(`${name} is empty.`);
  const kind = kindOf(bytes);
  const type = /\.[a-z]+$/.exec(name.toLowerCase())?.[0] ?? "";
  if (type === ".docx") {
    if (kind === "old-office") {
      throw new Unreadable(
        `${name} has a password on it, or is an old kind of Word file. Save it as an ordinary .docx and send it again.`,
      );
    }
    if (kind !== "zip")
      throw new Unsafe(
        `${name} isn't a Word file, whatever its name says. Save it from Word again.`,
      );
    checkWord(name, bytes);
  } else if (type === ".pdf") {
    if (kind !== "pdf")
      throw new Unsafe(`${name} isn't a PDF, whatever its name says. Export it again.`);
  } else if (type === ".png" || type === ".jpg" || type === ".jpeg") {
    // Any other picture is made again on the server before anyone sees it, so this is all it needs.
    if (kind !== (type === ".png" ? "png" : "jpeg")) {
      throw new Unsafe(
        `${name} isn't that kind of picture, whatever its name says. Export it again.`,
      );
    }
  } else if (kind !== "text") {
    throw new Unsafe(`${name} isn't plain text, whatever its name says. Send the document itself.`);
  } else if (type === ".svg" || type === ".drawio") checkPicture(name, bytes);
}

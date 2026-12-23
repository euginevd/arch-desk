import { DRAWN_FROM_TEXT } from "./word-look.ts";
import { partsOf } from "./zip.ts";

// The pictures on the pages of a Word file, in order, with the heading each one sits under. The ones
// in its headers and footers are left out: they're logos. So are the ones we drew from the design's
// own text, which come back in an edited copy.

export interface WordPicture {
  name: string;
  under: string | null;
  bytes: Uint8Array;
}
export interface WordPictures {
  pictures: WordPicture[];
  /** Ones of a kind that can't be opened here, such as an old Windows drawing. */
  cannot: Omit<WordPicture, "bytes">[];
}

const MOST = 10_000_000;
const plain = (xml: string) =>
  xml
    .replace(/<[^<>]*>/g, "")
    .replace(/&(?:amp|lt|gt|quot|apos);/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** Every picture in a Word file, up to `most`. The file has been checked already (file-safety.ts). */
export function wordPictures(bytes: Uint8Array, most: number): WordPictures {
  const found: WordPictures = { pictures: [], cannot: [] };
  const parts = partsOf(bytes) ?? [];
  const part = (name: string) => parts.find((each) => each.name === name);
  try {
    const page = part("word/document.xml")?.open(20_000_000).toString("utf8") ?? "";
    const links = part("word/_rels/document.xml.rels")?.open(2_000_000).toString("utf8") ?? "";
    const files = new Map(
      [...links.matchAll(/<Relationship\b[^<>]*>/g)].map(([tag]) => [
        /\sId="([^"]*)"/.exec(tag)?.[1],
        /\sTarget="([^"]*)"/.exec(tag)?.[1]?.replace(/^\/?(?:word\/)?/, "word/"),
      ]),
    );
    let under: string | null = null;
    const seen = new Set<string>();
    for (const paragraph of page.split("</w:p>")) {
      if (/<w:pStyle w:val="Heading[1-6]"/.test(paragraph)) under = plain(paragraph) || under;
      if (paragraph.includes(DRAWN_FROM_TEXT) && paragraph.includes("<wp:docPr")) continue;
      for (const [, id] of paragraph.matchAll(
        /<(?:a:blip|v:imagedata)\b[^<>]*\sr:(?:embed|id)="([^"]*)"/g,
      )) {
        const file = files.get(id);
        // Word can hold the same picture twice, once for older versions of itself.
        if (!file || seen.has(file)) continue;
        seen.add(file);
        if (found.pictures.length + found.cannot.length >= most) return found;
        const at = { name: file.replace(/^.*\//, ""), under };
        const body = /\.(?:png|jpe?g)$/i.test(file) ? part(file) : undefined;
        if (body) found.pictures.push({ ...at, bytes: body.open(MOST) });
        else found.cannot.push(at);
      }
    }
  } catch {
    // The words were read all the same, so a picture that can't be opened doesn't stop the document.
  }
  return found;
}

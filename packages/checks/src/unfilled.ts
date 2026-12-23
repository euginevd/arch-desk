import { asComment, noteForWord, noteIn } from "./guide.ts";
import { EVERY_VERSION, templateText } from "./templates.ts";

// Takes out whatever a file still has of the template it started from: the notes, the tables nobody
// filled and the smaller headings with nothing under them. What's left is what the person wrote, so
// an empty section still counts as empty and no agent reads a guide as part of the design.

const LINES = EVERY_VERSION.flatMap((template) => templateText(template).split("\n"));
const NOTES = LINES.flatMap((line) => noteIn(line) ?? []);

/** Word changes quotes and dashes as people type, so those and spaces don't count. */
const plain = (words: string) =>
  words
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2010-\u2015]/g, "-")
    .replace(/\s+/g, " ")
    .trim();

const WORD_NOTES = NOTES.map((note) => ({ note, words: plain(noteForWord(note)) }))
  // The longest first, in case one starts with another.
  .sort((a, b) => b.words.length - a.words.length);

/**
 * A line of a Word file as Markdown lines, when it starts with one of a template's notes. Anything
 * typed after the note, on the same line, is the person's own and is kept.
 */
export function noteFromWord(line: string): string[] | null {
  const words = plain(line);
  const found = WORD_NOTES.find((each) => words.startsWith(each.words));
  if (!found) return null;
  const rest = words.slice(found.words.length).trim();
  return [asComment(found.note), ...(rest ? [rest] : [])];
}

const isRow = (line: string) => /^\s*\|.*\|\s*$/.test(line);
const isDivider = (line: string) => /^[\s|:-]+$/.test(line) && line.includes("-");
const isBlank = (row: string) => !/[^\s|]/.test(row);
const rowKey = (row: string) => plain(row).replace(/\s*\|\s*/g, "|");
const OWN_ROWS = new Set(LINES.filter((line) => isRow(line) && !isDivider(line)).map(rowKey));
const OWN_HEADINGS = new Set(LINES.filter((line) => /^###/.test(line)).map(plain));

/** A table without its blank rows, or nothing when none of its rows are filled. */
function filled(table: readonly string[]): string[] {
  if (!isDivider(table[1] ?? "")) return [...table];
  const rows = table.slice(2);
  if (rows.every((row) => isBlank(row) || OWN_ROWS.has(rowKey(row)))) return [];
  return [...table.slice(0, 2), ...rows.filter((row) => !isBlank(row))];
}

const isHeading = (line: string) => /^\s{0,3}#{1,6}\s/.test(line);

export function withoutTemplate(text: string): string {
  const lines = text.split(/\r?\n/);
  const kept: string[] = [];
  let changed = false;
  let fence: string | null = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? "";
    const mark = /^\s{0,3}(```+|~~~+)/.exec(line)?.[1];
    if (mark && !fence) fence = mark;
    else if (mark && fence && mark.startsWith(fence)) fence = null;
    if (mark || fence) {
      kept.push(line);
    } else if (noteIn(line)) {
      changed = true;
    } else if (isRow(line)) {
      const table = [line];
      while (isRow(lines[i + 1] ?? "")) table.push(lines[++i] ?? "");
      const left = filled(table);
      if (left.length !== table.length) changed = true;
      kept.push(...left);
    } else {
      kept.push(line);
    }
  }
  // A file that never was one of these templates is left exactly as it came.
  if (!changed) return text;
  const own = kept.filter((line, i) => {
    if (!OWN_HEADINGS.has(plain(line))) return true;
    const next = kept.slice(i + 1).find((each) => each.trim());
    return next !== undefined && !isHeading(next);
  });
  return own
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

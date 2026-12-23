import { headings, hasWords } from "./intake.ts";
import { OUTLINE, type SectionId } from "./outline.ts";
import { noteIn } from "./guide.ts";

// A document someone wrote their own way, on its way into the solution design template. Code cuts it
// into numbered pieces and keeps count of them, so whatever an agent does with one, every piece ends
// up in a section or on the list of what was left out. Nothing goes missing quietly.

export interface Piece {
  /** Its place in the document, from 0. */
  at: number;
  /** The headings above it, the outermost first. */
  under: readonly string[];
  text: string;
  /** A diagram that's kept as text. It's carried over as it is, and never rewritten. */
  diagram: boolean;
}

/** Why something isn't in the rewritten design. */
export const LEFT_OUT = {
  "front-matter": "A contents page, change history or sign-off table",
  repeated: "Said somewhere else in the document",
  "not-design": "Not about the design, such as meeting notes or a project plan",
  detail: "More detail than a review needs",
  hidden: "It doesn't show on the page",
  unplaced: "Desk couldn't tell where it goes",
  shortened: "Most of it didn't make it into the shorter version",
} as const;
export type LeftOut = keyof typeof LEFT_OUT;
/** The reasons an agent can give. The rest come from code. */
export const AGENT_LEAVES = ["front-matter", "repeated", "not-design", "detail"] as const;

const DIAGRAM = /^\s{0,3}(?:```+|~~~+)\s*mermaid\b/i;

/** Every piece of a document: a paragraph, a list, a table or a block of code. Headings aren't. */
export function pieces(text: string): Piece[] {
  const lines = text.split(/\r?\n/);
  const marks = new Map(headings(lines).map((each) => [each.line, each]));
  const found: Piece[] = [];
  let path: { heading: string; level: number }[] = [];
  let now: string[] = [];
  let fence: string | null = null;
  const end = () => {
    const words = now.join("\n").trim();
    now = [];
    if (!words || noteIn(words) !== null) return;
    if (!/[\p{L}\p{N}]/u.test(words)) return;
    found.push({
      at: found.length,
      under: path.map((each) => each.heading),
      text: words,
      diagram: DIAGRAM.test(words),
    });
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? "";
    const heading = fence ? undefined : marks.get(i);
    if (heading) {
      end();
      path = [...path.filter((each) => each.level < heading.level), heading];
      i = heading.from;
      continue;
    }
    const mark = /^\s{0,3}(```+|~~~+)/.exec(line)?.[1];
    if (mark && !fence) {
      end();
      fence = mark;
      now.push(line);
    } else if (fence) {
      now.push(line);
      if (mark?.startsWith(fence)) {
        fence = null;
        end();
      }
    } else if (line.trim()) now.push(line);
    else end();
  }
  end();
  return found;
}

const own = new Map(OUTLINE.map(({ id, heading }) => [heading.toLowerCase(), id]));
/** The section a piece is in already, when it's under one of the template's own headings. */
export const homeOf = (piece: Piece): SectionId | null =>
  piece.under.map((each) => own.get(each.toLowerCase())).find((each) => each !== undefined) ?? null;

/** Where one piece goes: up to three sections, or why it goes in none. */
export type Placed = { to: readonly SectionId[] } | { why: LeftOut };

/** What code can place without an agent. The rest is null. */
export const placedByCode = (piece: Piece): Placed | null => {
  if (piece.diagram) return { to: ["diagram"] };
  if (!hasWords(piece.text)) return { why: "hidden" };
  const home = homeOf(piece);
  return home ? { to: [home] } : null;
};

/** Pieces in groups no longer than this, so each one fits in an agent's reading. */
export function batches(all: readonly Piece[], longest: number): Piece[][] {
  const out: Piece[][] = [];
  let size = longest;
  for (const piece of all) {
    if (size + piece.text.length > longest) {
      out.push([]);
      size = 0;
    }
    out.at(-1)?.push(piece);
    size += piece.text.length;
  }
  return out;
}

/** Smaller headings, put back above the pieces they were over. */
function withHeadings(all: readonly Piece[], from: number): string {
  const out: string[] = [];
  let last: readonly string[] = [];
  for (const piece of all) {
    const under = piece.under.slice(from);
    under.forEach((heading, i) => {
      if (last.slice(0, i + 1).join("\n") !== under.slice(0, i + 1).join("\n")) {
        out.push(`${"#".repeat(Math.min(6, 3 + i))} ${heading}`);
      }
    });
    last = under;
    out.push(piece.text);
  }
  return out.join("\n\n");
}

/** A section that can stay in the person's own words, because all of it is where it belongs. */
export function keptAs(id: SectionId, all: readonly Piece[]): string | null {
  const words = all.filter((piece) => !piece.diagram);
  if (!words.every((piece) => homeOf(piece) === id)) return null;
  const at = all.map((piece) =>
    piece.under.findIndex((each) => own.get(each.toLowerCase()) === id),
  );
  const depth = at.find((each) => each >= 0) ?? -1;
  return withHeadings(
    all.map((piece, i) => ((at[i] ?? -1) < 0 ? { ...piece, under: [] } : piece)),
    depth + 1,
  );
}

const WORDS = "two three four five six seven eight nine ten eleven twelve".split(" ");
/** Every number in it, with "four" and "4" as the same one. */
export const numbersIn = (text: string): string[] =>
  text
    .toLowerCase()
    .replace(/\b[a-z]+\b/g, (word) => {
      const at = WORDS.indexOf(word);
      return at < 0 ? word : String(at + 2);
    })
    .match(/\d+(?:[.,:]\d+)*/g) ?? [];

/** Names made of capitals or with one inside, such as AWS or PostgreSQL. */
const namesIn = (text: string): string[] =>
  text.match(/\b[A-Za-z0-9]*[A-Z0-9][A-Za-z0-9]*[A-Z][A-Za-z0-9]*\b/g) ?? [];

/** Numbers and names in the new words that the old ones never had. The likeliest things to be made up. */
export function madeUp(text: string, from: string): string[] {
  const numbers = new Set(numbersIn(from));
  const lower = from.toLowerCase();
  return [
    ...new Set([
      ...numbersIn(text).filter((each) => !numbers.has(each)),
      ...namesIn(text).filter((each) => !lower.includes(each.toLowerCase())),
    ]),
  ];
}

const content = (text: string) =>
  new Set(text.toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}'-]{3,}|\d+/gu) ?? []);
/** Less of a piece than this in the new words, and it's as good as left out. */
const ENOUGH = 0.35;

/** Whether enough of a piece's own words are in what was written from it. */
export function carriedOver(piece: string, text: string): boolean {
  const words = content(piece);
  if (!words.size) return true;
  const there = content(text);
  const kept = (all: string[]) => all.filter((each) => there.has(each)).length / all.length;
  // Two pages can say much the same about different things, and the numbers and codes tell them apart.
  const own = [...words].filter((each) => /\d/.test(each));
  return kept([...words]) >= ENOUGH && (!own.length || kept(own) >= ENOUGH);
}

/** What wasn't carried over, with neighbours under one heading and for one reason as one. */
export interface Dropped {
  /** Its first piece, which names it. */
  at: number;
  pieces: number[];
  under: string | null;
  text: string;
  why: LeftOut;
}
export function dropped(all: readonly Piece[], why: ReadonlyMap<number, LeftOut>): Dropped[] {
  const out: Dropped[] = [];
  for (const piece of all) {
    const reason = why.get(piece.at);
    if (!reason) continue;
    const under = piece.under.at(-1) ?? null;
    const last = out.at(-1);
    if (last?.why === reason && last.under === under && last.pieces.at(-1) === piece.at - 1) {
      last.pieces.push(piece.at);
      last.text += `\n\n${piece.text}`;
    } else out.push({ at: piece.at, pieces: [piece.at], under, text: piece.text, why: reason });
  }
  return out;
}

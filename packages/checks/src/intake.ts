import { type Design, type Part, PARTS } from "@arch-desk/schemas";
import { without } from "./scan.ts";
import { withoutTemplate } from "./unfilled.ts";

// Intake: does a design have the four things a review needs? It looks for a heading for each one
// and something under it. Whether they're right is for the architects. No model is called.

export interface DesignFile {
  name: string;
  /** The file as text. See readDesignFile for what can be read. */
  text: string;
  /** A diagram file counts as the diagram, whatever it says inside. */
  diagram?: boolean;
  /** It has pictures in it, and any of them could be the diagram. */
  pictures?: boolean;
  /** How many pages, when it's a PDF. */
  pages?: number;
  /** Words in the file that don't show on its page, such as white ones. */
  unseen?: readonly string[];
  /** Words there's no honest reason for: too small to read, off the page, or set to be hidden. */
  buried?: readonly string[];
  /** What its page headers, footers and own details say, where a marking usually is. */
  edges?: readonly string[];
}

export interface Intake {
  /** What each part was found to be. A missing part isn't here. */
  parts: Partial<Design["parts"]>;
  missing: Part[];
  /** Every file joined up, which is what the agents read and quotes are checked against. */
  text: string;
}

/** What to tell the project team to add. */
export const WHAT_TO_ADD: Record<Part, string> = {
  summary: "Summary: what it's for, who uses it and what changes, in a page or less.",
  diagram: "Diagram: the main parts, and how data moves between them.",
  data: "Data: what data it handles, and how sensitive that is.",
  systems: "Systems: every system it touches.",
};

export interface Section {
  heading: string;
  level: number;
  body: string;
}

const LINES = /\r?\n/;
const clean = (heading: string) => heading.replace(/[*_`]/g, "").trim();

/** A heading without the marks that can close it. Read from the end, so its length doesn't matter. */
function unhashed(heading: string): string {
  const words = heading.trimEnd();
  let end = words.length;
  while (end > 1 && words[end - 1] === "#") end--;
  return words.slice(0, end).trimEnd();
}

/** Every heading in some markdown. `line` is its own line, and `from` is the last line of it. */
export function headings(
  lines: readonly string[],
): { heading: string; level: number; line: number; from: number }[] {
  const found: { heading: string; level: number; line: number; from: number }[] = [];
  let fence: string | null = null;
  lines.forEach((line, i) => {
    const mark = /^\s{0,3}(```+|~~~+)/.exec(line)?.[1];
    if (mark) {
      if (!fence) fence = mark;
      else if (mark.startsWith(fence)) fence = null;
      return;
    }
    if (fence) return;
    const hash = /^\s{0,3}(#{1,6})\s+(\S.*)$/.exec(line);
    if (hash?.[1] && hash[2]) {
      found.push({
        heading: clean(unhashed(hash[2])),
        level: hash[1].length,
        line: i,
        from: i,
      });
      return;
    }
    // A line underlined with === or --- is a heading too.
    const under = /^\s{0,3}(=+|-{3,})\s*$/.exec(line)?.[1];
    const above = lines[i - 1]?.trim();
    if (under && above && !/^[|>*+-]/.test(above) && found.at(-1)?.from !== i - 1) {
      const level = under.startsWith("=") ? 1 : 2;
      found.push({ heading: clean(above), level, line: i - 1, from: i });
    }
  });
  return found;
}

/** Splits markdown at its headings. A section holds the smaller sections under it. */
export function sections(text: string): Section[] {
  const lines = text.split(LINES);
  const found = headings(lines);
  return found.map((each, i) => {
    let at = i + 1;
    while ((found[at]?.level ?? 0) > each.level) at++;
    const next = found[at];
    return {
      heading: each.heading,
      level: each.level,
      body: lines
        .slice(each.from + 1, next?.from ?? lines.length)
        .join("\n")
        .trim(),
    };
  });
}

/** Other names people give a part. They count only when no heading uses the part's own. */
const ALSO: Record<Part, readonly string[]> = {
  summary: ["overview", "introduction", "purpose"],
  diagram: [],
  data: [],
  systems: ["system", "integrations", "interfaces", "dependencies"],
};

/** How well a heading has these names: 3 exactly, 2 as its last word, 1 as its first, 0 not at all. */
export function named(heading: string, names: readonly string[]): number {
  const words = heading
    .toLowerCase()
    .replace(/^[\s\d.)(]+/, "")
    .replace(/[^a-z\s-]/g, " ")
    .trim()
    .split(/[\s-]+/);
  if (words.length === 1 && names.includes(words[0] ?? "")) return 3;
  if (names.includes(words.at(-1) ?? "")) return 2;
  return names.includes(words[0] ?? "") ? 1 : 0;
}
const fits = (heading: string, part: Part): number =>
  named(heading, part === "diagram" ? ["diagram", "diagrams"] : [part]) ||
  named(heading, ALSO[part]) / 10;

/**
 * Headings with nothing under them but more headings don't count as an answer, and nor does what a
 * template came with.
 */
export const hasWords = (body: string) =>
  without(withoutTemplate(body), "<!--", "-->")
    .split(/\r?\n/)
    .some((line) => /[\p{L}\p{N}]/u.test(line) && !/^\s{0,3}#{1,6}\s/.test(line));

export function intake(files: DesignFile[]): Intake {
  const parts: Partial<Design["parts"]> = {};
  const all = files.flatMap((file) => (file.diagram ? [] : sections(file.text)));
  for (const part of PARTS) {
    // The best-named heading wins, and the first of equals. "Data flow diagram" names the diagram.
    const best = all
      .map((section) => {
        const score = fits(section.heading, part);
        const other = Math.max(
          ...PARTS.filter((p) => p !== part).map((p) => fits(section.heading, p)),
        );
        return { section, score: score > other ? score : 0 };
      })
      .filter(({ section, score }) => score > 0 && hasWords(section.body))
      .sort((a, b) => b.score - a.score)[0];
    if (best) {
      parts[part] = { heading: best.section.heading, text: best.section.body };
    } else if (part === "diagram") {
      const file = files.find((each) => each.diagram && hasWords(each.text));
      if (file) parts.diagram = { heading: file.name, text: file.text.trim() };
    }
  }
  return {
    parts,
    missing: PARTS.filter((part) => !parts[part]),
    text:
      files.length === 1 && files[0]
        ? files[0].text.trim()
        : files.map((file) => `<!-- ${file.name} -->\n\n${file.text.trim()}`).join("\n\n"),
  };
}

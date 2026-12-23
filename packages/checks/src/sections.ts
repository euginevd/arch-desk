import { type Design, type Evidence, type Part, PARTS } from "@arch-desk/schemas";
import { headings } from "./intake.ts";
import { quoteIsIn } from "./quote.ts";

// Splits a design where its headings are, so a finding can open beside the part it's about. The
// sections are in order, and between them they hold every word.

export interface DesignSection {
  /** Such as s-3. It stays the same for one version of a design. */
  id: string;
  /** Empty for words before the first heading. */
  heading: string;
  /** 1 to 6, as in markdown. A file's own name is 1. */
  level: number;
  /** Everything under the heading, up to the next heading of any size. */
  text: string;
  /** Which of the four parts this sits in, if any. */
  part: Part | null;
}

export function designSections(
  text: string,
  parts: Partial<Design["parts"]>,
  files: readonly string[] = [],
): DesignSection[] {
  const lines = text.split(/\r?\n/);
  // Intake marks where each file starts when there's more than one.
  const names = new Map(files.map((name) => [`<!-- ${name} -->`, name]));
  const starts = [
    ...headings(lines),
    ...lines.flatMap((line, i) => {
      const name = names.get(line);
      return name === undefined ? [] : [{ heading: name, level: 1, line: i, from: i }];
    }),
  ].sort((a, b) => a.line - b.line);

  let inside: { part: Part; level: number } | null = null;
  const used = new Set<Part>();
  const partAt = (heading: string, level: number): Part | null => {
    if (inside && level <= inside.level) inside = null;
    const own = PARTS.find((part) => !used.has(part) && parts[part]?.heading === heading);
    if (own) {
      used.add(own);
      inside = { part: own, level };
    }
    return inside?.part ?? null;
  };

  const before = lines.slice(0, starts[0]?.line ?? lines.length).join("\n");
  const found = starts.map((start, i) => ({
    heading: start.heading,
    level: start.level,
    text: lines
      .slice(start.from + 1, starts[i + 1]?.line ?? lines.length)
      .join("\n")
      .trim(),
    part: partAt(start.heading, start.level),
  }));
  return [
    ...(before.trim() ? [{ heading: "", level: 1, text: before.trim(), part: null }] : []),
    ...found,
  ].map((section, i) => ({ id: `s-${String(i + 1)}`, ...section }));
}

const plain = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}.]+/gu, " ")
    .trim();

/** The section a finding is about: where its quote is, or else the one it names. */
export function sectionOf(
  sections: readonly DesignSection[],
  finding: { where: string; evidence: Evidence },
): string | null {
  const { evidence } = finding;
  if (evidence.kind === "quoted") {
    const own = sections.find(
      (each) => quoteIsIn(each.text, evidence.quote) || quoteIsIn(each.heading, evidence.quote),
    );
    if (own) return own.id;
  }
  const where = plain(finding.where);
  // "Section 4.2, Case summary step" names 4.2 before it names any words.
  const number = /\b\d+(?:\.\d+)*\b/.exec(where)?.[0];
  const numbered =
    number &&
    sections.find((each) => plain(each.heading).split(" ")[0]?.replace(/\.$/, "") === number);
  if (numbered) return numbered.id;
  const named = sections
    .map((each) => ({ id: each.id, name: plain(each.heading).replace(/^[\d.]+ /, "") }))
    .filter(({ name }) => name && ` ${where} `.includes(` ${name} `))
    .sort((a, b) => b.name.length - a.name.length)[0];
  return named?.id ?? null;
}

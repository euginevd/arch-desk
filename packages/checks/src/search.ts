import type { DesignSection } from "./sections.ts";

// Finds words in a design that's already open in memory. Nothing here is an index, and nothing is
// kept: the designs are sealed in the database, and a copy to search would be a copy anyone with the
// database could read (docs/decisions).

export const SEARCH_LIMITS = { words: 200, terms: 12, sections: 3, snippet: 180 } as const;

/** What to look for: whole words by how they start, and "quoted words" as they are. */
export interface Terms {
  terms: readonly RegExp[];
}

/** Words that are in every question and every design. */
const COMMON = new Set(
  "a about all an and any are as at be by can design designs did do does for from has have how i in is it its me my of on or our show that the their them there these they this to use uses was we what when where which who why will with".split(
    " ",
  ),
);
const escape = (words: string) => words.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** A word without its ending, so "hosted" finds "hosting". Short words stay whole. */
const stem = (word: string) => {
  const cut = word.replace(/'s$/, "").replace(/(?:ing|ed|es|s)$/, "");
  return cut.length >= 4 ? cut : word;
};

const spaced = (words: string) =>
  words
    .normalize("NFKC")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u2010-\u2015]/g, "-");

export function searchTerms(query: string): Terms {
  const found = [
    ...spaced(query.slice(0, SEARCH_LIMITS.words)).matchAll(
      /"([^"]+)"|[\p{L}\p{N}]+(?:'\p{L}+)*/gu,
    ),
  ];
  const every = found.map(([word, quoted]) => ({
    quoted: quoted !== undefined,
    words: (quoted ?? word).trim().toLowerCase(),
  }));
  const useful = every.filter((each) => each.quoted || !COMMON.has(each.words));
  const kept = (useful.length ? useful : every).filter((each) => each.words);
  const sources = kept.map(
    ({ quoted, words }) =>
      `(?<![\\p{L}\\p{N}])${
        quoted ? words.split(/\s+/).map(escape).join("\\s+") : escape(stem(words))
      }`,
  );
  return {
    terms: [...new Set(sources)]
      .slice(0, SEARCH_LIMITS.terms)
      .map((source) => new RegExp(source, "iu")),
  };
}

export interface SectionHit {
  /** The section's id, such as s-3. */
  section: string;
  heading: string;
  /** The words around the first match, without Markdown's marks. */
  snippet: string;
}
export interface Match {
  score: number;
  hits: SectionHit[];
}

const unmarked = (text: string) =>
  spaced(text)
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/^\s*\|?[\s:|-]*-{3}[\s:|-]*$/gm, " ")
    .replace(/[*_`#>|]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

function snippet(text: string, at: number): string {
  const { snippet: most } = SEARCH_LIMITS;
  let from = Math.max(0, at - Math.floor(most / 3));
  if (from > 0) from = text.indexOf(" ", from) + 1;
  // One long word with no space near it.
  if (from > at) from = at;
  const to = from + most;
  const end = to < text.length ? Math.max(text.lastIndexOf(" ", to), at + 1) : text.length;
  return `${from > 0 ? "…" : ""}${text.slice(from, end)}${end < text.length ? "…" : ""}`;
}

/**
 * Where these words are in a design, or null. With "all", every word has to be somewhere in it,
 * in its name included. With "any", one is enough, and more of them count for more.
 */
export function searchDesign(
  { terms }: Terms,
  design: { name: string; sections: readonly DesignSection[] },
  need: "all" | "any",
): Match | null {
  if (!terms.length) return null;
  const name = spaced(design.name);
  const seen = new Set<RegExp>();
  let score = 0;
  for (const term of terms) {
    if (!term.test(name)) continue;
    seen.add(term);
    score += 5;
  }
  const hits = design.sections.flatMap((section) => {
    const heading = unmarked(section.heading);
    const text = unmarked(section.text);
    let own = 0;
    let first = -1;
    for (const term of terms) {
      const at = text.search(term);
      const inHeading = term.test(heading);
      if (at < 0 && !inHeading) continue;
      seen.add(term);
      own += (at < 0 ? 0 : 2) + (inHeading ? 1 : 0);
      if (at >= 0 && (first < 0 || at < first)) first = at;
    }
    return own
      ? [{ own, hit: { section: section.id, heading, snippet: snippet(text, Math.max(0, first)) } }]
      : [];
  });
  if (!seen.size || (need === "all" && seen.size < terms.length)) return null;
  hits.sort((a, b) => b.own - a.own);
  return {
    score: score + seen.size * 10 + (hits[0]?.own ?? 0),
    hits: hits.slice(0, SEARCH_LIMITS.sections).map((each) => each.hit),
  };
}

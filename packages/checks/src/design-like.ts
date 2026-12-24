import { pieces } from "./rewrite.ts";

// Whether a document someone sent in reads like a solution design at all. A handbook, an invoice or a
// contract cut up and sorted into the template looks like an answer in every section and is none.
// It's only a doubt: the person can always say it is one. It reads headings and calls no model.

/** What a design's headings are about, in anyone's words. */
const TOPICS: readonly RegExp[] = [
  /\b(summary|overview|introduction|background|purpose|scope|context|problem|objectives?|goals?)\b/i,
  /\b(diagrams?|architecture|components?|solution|design|how it works|workflow)\b/i,
  /\b(data|information|records?|retention)\b/i,
  /\b(systems?|integrations?|interfaces?|apis?|dependencies)\b/i,
  /\b(hosting|hosted|infrastructure|deployment|environments?|platform)\b/i,
  /\b(security|access|identity|sign-?in|privacy|threats?|risks?)\b/i,
  /\b(availability|resilience|recovery|backups?|support|monitoring|performance|running it)\b/i,
  /\b(costs?|budget|pricing)\b/i,
  /\b(decisions?|options?|alternatives?|requirements?|assumptions?|constraints?|exceptions?)\b/i,
];
/** What a document calls itself when it's a design. */
const SAYS_SO =
  /\b(solution|system|technical|detailed|high[- ]level|low[- ]level|software) (design|architecture)\b|\bdesign (document|doc|proposal)\b|\b(HLD|LLD|SAD)\b/i;
/** Where it would say so. */
const START = 300;
/** Shorter than this with no headings, it's someone's notes, and those are welcome. */
const NOTES = 8_000;
/** A section's name is short, and starts or ends with its topic. A handbook's chapter is a sentence. */
const LONGEST = 5;
function topicsOf(heading: string): number[] {
  const words = heading.replace(/^[\s\d.)(]+/, "").trim();
  if (words.split(/\s+/).length > LONGEST) return [];
  return TOPICS.flatMap((topic, i) => {
    const at = topic.exec(words);
    const ends = at && (at.index === 0 || at.index + at[0].length >= words.length);
    return ends ? [i] : [];
  });
}
/** At least this much of a design is under headings a design has, and on this many topics. */
const SHARE = 0.4;
const BREADTH = 3;

/** How much of it sits under a design's headings, from 0 to 1, and how many topics they cover. */
export function designSigns(text: string): { share: number; topics: number; headed: number } {
  const all = pieces(text);
  const total = all.reduce((sum, piece) => sum + piece.text.length, 0) || 1;
  // A title is over nearly everything, so it says nothing about the parts.
  const over = new Map<string, number>();
  for (const piece of all)
    for (const each of new Set(piece.under))
      over.set(each, (over.get(each) ?? 0) + piece.text.length);
  const under = (piece: (typeof all)[number]) =>
    piece.under.filter((each) => (over.get(each) ?? 0) / total < 0.8);
  const topics = new Set<number>();
  let about = 0;
  let headed = 0;
  for (const piece of all) {
    const own = under(piece);
    if (own.length) headed += piece.text.length;
    const found = own.flatMap(topicsOf);
    if (found.length) about += piece.text.length;
    for (const each of found) topics.add(each);
  }
  return { share: about / total, topics: topics.size, headed: headed / total };
}

/** Whether it reads like a solution design. */
export function looksLikeDesign(text: string): boolean {
  if (SAYS_SO.test(text.trim().slice(0, START))) return true;
  const { share, topics, headed } = designSigns(text);
  if (headed < 0.2) return text.length < NOTES;
  return share >= SHARE && topics >= BREADTH;
}

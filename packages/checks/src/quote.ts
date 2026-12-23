// A finding marked "quoted" has to use the design's exact words. Only what copying changes is
// forgiven: spaces and line breaks, curly quotes, and markdown's own marks.
const plain = (text: string) =>
  text
    .normalize("NFKC")
    .replace(/[\u2018\u2019\u201b]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2010-\u2015]/g, "-")
    .replace(/[*_`|]/g, "")
    .replace(/\s+/g, " ")
    .trim();

/** Anything shorter could be found in any design, so it proves nothing. */
export const QUOTE_MIN = 12;

/** True when these words are really in the design. */
export function quoteIsIn(design: string, quote: string): boolean {
  const words = plain(quote).replace(/^"+|"+$/g, "");
  return words.length >= QUOTE_MIN && plain(design).includes(words);
}

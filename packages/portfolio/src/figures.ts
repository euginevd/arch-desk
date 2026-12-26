// The planners use only the costs and dates they're given (docs/planners.md 2). A prompt can ask for
// that, but only code can hold it. This finds every figure and date in what a planner wrote, and
// names each one that isn't in what it was given, so a guess never reaches a plan.
//
// It reads figures the way people write them: $120,000, 120k, 0.12 million, 30 June 2027, June 2027,
// Q2 2027, two years. A code such as CLM2 or STD-901 counts as well, so a made-up one is caught too.
// Rounding is a new figure. Words such as "soon" or "twice as much" aren't figures, so they pass.

const MONTHS = [
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
];
const MONTH = `(?:${MONTHS.join("|")}|jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec)`;
const monthOf = (word: string) =>
  MONTHS.findIndex((month) => month.startsWith(word.toLowerCase().slice(0, 3))) + 1;

const SMALL = [
  "zero",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
  "eleven",
  "twelve",
  "thirteen",
  "fourteen",
  "fifteen",
  "sixteen",
  "seventeen",
  "eighteen",
  "nineteen",
];
const TENS = ["twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
const wordValue = (words: string): number =>
  words
    .toLowerCase()
    .split(/[\s-]+/)
    .reduce((sum, word) => {
      const small = SMALL.indexOf(word);
      return sum + (small >= 0 ? small : (TENS.indexOf(word) + 2) * 10);
    }, 0);

const TIMES: Record<string, number> = {
  k: 1e3,
  thousand: 1e3,
  m: 1e6,
  million: 1e6,
  b: 1e9,
  bn: 1e9,
  billion: 1e9,
};

type Figure =
  | { kind: "date"; year: number; month: number; day: number }
  | { kind: "month"; year: number | null; month: number; day: number | null }
  | { kind: "quarter"; year: number; quarter: number }
  | { kind: "number"; value: number }
  /** Letters and digits together, or a round number in words, such as "a million". */
  | { kind: "word"; text: string };
interface Found {
  /** As it was written. */
  text: string;
  figure: Figure;
}

const NUMBER = String.raw`\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?`;
const WORDS = `(?:${[...TENS, ...SMALL].join("|")})`;
const UNIT =
  "(?:(?:calendar|financial|business|working)[ -])?(?:hour|day|week|fortnight|month|quarter|year|decade|dollar|cent|percent|per cent|thousand|million|billion)";

/** One pattern for each way to write a figure, tried in this order at each place in the text. */
const READERS: readonly [pattern: string, read: (found: string[]) => Figure][] = [
  [
    String.raw`\b(\d{4})-(\d{2})-(\d{2})\b`,
    ([, y, m, d]) => ({ kind: "date", year: Number(y), month: Number(m), day: Number(d) }),
  ],
  [
    String.raw`\b(\d{1,2})/(\d{1,2})/(\d{4})\b`,
    ([, d, m, y]) => ({ kind: "date", year: Number(y), month: Number(m), day: Number(d) }),
  ],
  [
    String.raw`\b(\d{1,2})(?:st|nd|rd|th)?(?: of)? (${MONTH})\b\.?(?:,? (\d{4})\b)?`,
    ([, d, m = "", y]) =>
      y
        ? { kind: "date", year: Number(y), month: monthOf(m), day: Number(d) }
        : { kind: "month", year: null, month: monthOf(m), day: Number(d) },
  ],
  [
    String.raw`\b(${MONTH})\.? (\d{1,2})(?:st|nd|rd|th)?,? (\d{4})\b`,
    ([, m = "", d, y]) => ({
      kind: "date",
      year: Number(y),
      month: monthOf(m),
      day: Number(d),
    }),
  ],
  [
    String.raw`\b(${MONTH})\.?,? (\d{4})\b`,
    ([, m = "", y]) => ({ kind: "month", year: Number(y), month: monthOf(m), day: null }),
  ],
  [
    String.raw`\bQ([1-4])[ ,/-]*(\d{4})\b`,
    ([, q, y]) => ({ kind: "quarter", year: Number(y), quarter: Number(q) }),
  ],
  [
    // A month with no year. "May" and "march" are also plain words, so they need a hint.
    String.raw`\b((?:january|february|april|june|july|august|september|october|november|december)|(?<=\b(?:in|by|before|until|after|from|since|early|late|mid|of) )(?:may|march))\b`,
    ([, m = ""]) => ({ kind: "month", year: null, month: monthOf(m), day: null }),
  ],
  [
    String.raw`(${NUMBER})(?:[ -]?(thousand|million|billion|bn|k|m|b))?(?![\w]|[.,]\d)`,
    ([, n = "", times]) => ({
      kind: "number",
      value: scaled(Number(n.replaceAll(",", "")), times),
    }),
  ],
  [
    String.raw`\b(${WORDS}(?:[ -]${WORDS})?)[ -](?=${UNIT}s?\b)(thousand|million|billion)?`,
    ([, words = "", times]) => ({ kind: "number", value: scaled(wordValue(words), times) }),
  ],
  [
    String.raw`\b(?:half a |a |several |few |many )?(?:hundreds?|thousands?|millions?|billions?)\b`,
    ([text = ""]) => ({ kind: "word", text: text.toLowerCase() }),
  ],
  [
    // CLM2, FY27, D-0004: letters with digits. It isn't a sum, so it has to be there as written.
    String.raw`[A-Za-z][\w-]*\d[\w-]*|\d+[A-Za-z][\w-]*`,
    ([text = ""]) => ({ kind: "word", text: text.toLowerCase() }),
  ],
  // Digits of any other alphabet.
  [String.raw`\p{N}+`, ([text = ""]) => ({ kind: "word", text })],
];

const scaled = (value: number, times: string | undefined) =>
  // Rounded, because 1.1 million comes out as 1100000.0000000001.
  Math.round(value * (TIMES[times?.toLowerCase() ?? ""] ?? 1) * 1e4) / 1e4;

/** Every figure in the text, in order. */
function read(text: string): Found[] {
  const words = text
    .normalize("NFKC")
    .replace(/[\u2010-\u2015]/g, "-")
    .replace(/\s+/g, " ")
    // AUD120000 is a sum, not a code.
    .replace(/\b(?:AUD|USD|NZD|A(?=\$)|US(?=\$))\$? ?(?=\d)/g, "$");
  const patterns = READERS.map(([pattern, make]) => ({ find: new RegExp(pattern, "iuy"), make }));
  const found: Found[] = [];
  let at = 0;
  while (at < words.length) {
    const inWord = at > 0 && /\w/.test(words[at - 1] ?? "") && /\w/.test(words[at] ?? "");
    const hit = inWord
      ? null
      : patterns.reduce<{ match: RegExpExecArray; make: (m: string[]) => Figure } | null>(
          (best, { find, make }) => {
            if (best) return best;
            find.lastIndex = at;
            const match = find.exec(words);
            return match?.[0] ? { match, make } : null;
          },
          null,
        );
    if (hit) {
      found.push({ text: hit.match[0].trim(), figure: hit.make([...hit.match]) });
      at += hit.match[0].length;
    } else at += 1;
  }
  return found;
}

// The same list is checked against again and again, so what was read from it is kept for a while.
const kept = new Map<string, Figure[]>();
function figuresOf(given: string): Figure[] {
  const known = kept.get(given) ?? read(given).map((each) => each.figure);
  if (kept.size >= 50) kept.clear();
  kept.set(given, known);
  return known;
}

/** Whether one figure is among the ones that were given. A month fits a date that's in it. */
function isGiven(figure: Figure, given: readonly Figure[]): boolean {
  return given.some((each) => {
    switch (figure.kind) {
      case "date":
        return (
          each.kind === "date" &&
          each.year === figure.year &&
          each.month === figure.month &&
          each.day === figure.day
        );
      case "month":
        return (
          (each.kind === "date" || each.kind === "month") &&
          each.month === figure.month &&
          (figure.year === null || each.year === figure.year) &&
          (figure.day === null || each.day === figure.day)
        );
      case "quarter":
        return (
          (each.kind === "quarter" &&
            each.year === figure.year &&
            each.quarter === figure.quarter) ||
          ((each.kind === "date" || each.kind === "month") &&
            each.year === figure.year &&
            Math.ceil(each.month / 3) === figure.quarter)
        );
      case "number":
        return each.kind === "number"
          ? each.value === figure.value
          : // A year by itself, when a date in it was given.
            each.kind !== "word" && each.year === figure.value;
      case "word":
        return each.kind === "word" && each.text === figure.text;
    }
  });
}

/** Every figure and date in `text` that isn't in `given`, as it was written, each once. */
export function strangeFigures(text: string, given: string): string[] {
  const own = read(text);
  if (!own.length) return [];
  const known = figuresOf(given);
  return [...new Set(own.filter(({ figure }) => !isGiven(figure, known)).map((each) => each.text))];
}

import { type Section, sections } from "./intake.ts";

// The key facts in a solution design, read from the template's own tables. Nothing is stored twice,
// so they can't drift from the design. No model is called, and nothing is guessed: a fact that isn't
// there is null, and what comes back is the design's own words.

export interface KeyFacts {
  owner: string | null;
  technicalOwner: string | null;
  /** Where it runs. */
  hosting: string | null;
  /** What it says about data stored or read overseas. */
  overseas: { says: string; answer: "yes" | "no" } | null;
  /** The levels its data is given, each once. */
  sensitivity: string[];
  /** The systems it touches. */
  systems: string[];
}

interface Table {
  /** In small letters. Both are empty over a table of questions. */
  columns: string[];
  rows: string[][];
}

const DIVIDER = /^\s*\|?[\s:|-]*-[\s:|-]*\|?\s*$/;
const plain = (words: string) => words.replace(/[*_`]/g, "").replace(/\s+/g, " ").trim();
const cells = (line: string) =>
  line
    .trim()
    .replace(/^\||\|$/g, "")
    .split(/(?<!\\)\|/)
    .map((each) => plain(each.replaceAll("\\|", "|")));

/** The tables in some Markdown, leaving out what's inside a block of code. */
function tables(text: string): Table[] {
  const found: Table[] = [];
  let open: Table | null = null;
  let fence: string | null = null;
  const lines = text.split(/\r?\n/);
  lines.forEach((line, i) => {
    const mark = /^\s{0,3}(```+|~~~+)/.exec(line)?.[1];
    if (mark && (!fence || mark.startsWith(fence))) {
      fence = fence ? null : mark;
      open = null;
      return;
    }
    if (fence || !line.includes("|")) {
      open = null;
      return;
    }
    if (open) {
      if (!DIVIDER.test(line)) open.rows.push(cells(line));
    } else if (DIVIDER.test(lines[i + 1] ?? "") && (lines[i + 1] ?? "").includes("|")) {
      open = { columns: cells(line).map((each) => each.toLowerCase()), rows: [] };
      found.push(open);
    }
  });
  return found;
}

/** "Not known yet", a dash and an empty cell all say nothing. */
const answered = (words: string | undefined): string | null =>
  words &&
  /[\p{L}\p{N}]/u.test(words) &&
  !/^(not known|unknown|tbc|tbd|to be confirmed)\b/i.test(words)
    ? words
    : null;

/** The answer beside the first question that has these words. */
function answerTo(all: readonly Table[], question: RegExp): string | null {
  for (const { columns, rows } of all) {
    if (columns.length !== 2) continue;
    for (const [asked = "", answer] of [columns, ...rows]) {
      const found = question.test(asked) ? answered(answer) : null;
      if (found) return found;
    }
  }
  return null;
}

/** What's in the first column with these words in its name, each once. */
function column(all: readonly Table[], name: RegExp): string[] {
  const found = all.flatMap(({ columns, rows }) => {
    const at = columns.findIndex((each) => name.test(each));
    return at < 0 ? [] : rows.flatMap((row) => answered(row[at]) ?? []);
  });
  const seen = new Set<string>();
  return found.filter((each) => {
    const key = each.toLowerCase();
    return !seen.has(key) && seen.add(key);
  });
}

const under = (all: readonly Section[], heading: RegExp) =>
  tables(
    all
      .filter((each) => each.level <= 2 && heading.test(each.heading))
      .map((each) => each.body)
      .join("\n\n"),
  );

export function keyFacts(text: string): KeyFacts {
  const all = sections(text);
  const every = tables(text);
  const overseas = answerTo(every, /\boverseas\b/i);
  return {
    owner: answerTo(every, /^business owner$/i) ?? answerTo(every, /^owner$/i),
    technicalOwner: answerTo(every, /^technical owner$/i),
    hosting: answerTo(every, /^where it runs\b/i),
    overseas: overseas
      ? {
          says: overseas,
          answer: /^(no\b|none\b|nothing\b|never\b|n\/a\b)/i.test(overseas) ? "no" : "yes",
        }
      : null,
    sensitivity: column(under(all, /\bdata\b/i), /\b(sensitive|sensitivity|classification)\b/),
    systems: column(under(all, /\b(systems|integrations)\b/i), /^(name|system)\b/),
  };
}

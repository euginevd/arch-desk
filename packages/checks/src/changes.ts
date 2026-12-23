import { headings } from "./intake.ts";
import { without } from "./scan.ts";
import { withoutCopyFacts } from "./copies.ts";

// What's different between two versions of a design, a section at a time, and how a copy someone
// edited somewhere else goes back in. Word and PDF lose some markup on the way, such as bold and what
// kind of code a diagram is, so only the words are compared, and words that match keep the markup
// they had in arch-desk. No agent takes part.

/** One section that isn't the same. Null on a side means it isn't there. */
export interface SectionChange {
  heading: string;
  before: string | null;
  after: string | null;
}

/** A change someone made in their copy. */
export interface CopyChange extends SectionChange {
  /** What the latest version has, which is what's kept when they don't use theirs. */
  now: string | null;
  /** The latest version changed it too, in another way, so a person picks. */
  clash: boolean;
}

/** The words before the first section, under the title and its table. */
const START = "The start";
/** The rows of the title table that people fill in, such as who owns it. */
const DETAILS = "Details";
/** The rows arch-desk writes itself, new for each version. */
const WRITTEN = ["", "Version", "Status", "Date", "Author", "Template"];
const TABLE = "|  |  |\n| --- | --- |\n";
const isDetail = (line: string) => {
  const label = /^\s*\|([^|]*)\|/.exec(line)?.[1]?.trim();
  return label !== undefined && !/^:?-+:?$/.test(label) && !WRITTEN.includes(label);
};

interface Part {
  /** Its heading, with a count when two are the same. */
  key: string;
  /** Its heading line as written, or null for the start. */
  title: string | null;
  text: string;
}

/** The title and its table, then each section. */
function split(text: string): { top: string; parts: Part[] } {
  const lines = text.split(/\r?\n/);
  const marks = headings(lines).filter((each, i) => each.level === 2 || (each.level === 1 && i));
  const slice = (from: number, to?: number) => lines.slice(from, to).join("\n").trim();
  const first = slice(0, marks[0]?.line ?? lines.length);
  const above = /^(?:\s*(?:<!--.*?-->|#\s.*|\|.*))*/.exec(first)?.[0].trim() ?? "";
  const seen = new Map<string, number>();
  const parts = marks.map((each, i): Part => {
    const n = (seen.get(each.heading) ?? 0) + 1;
    seen.set(each.heading, n);
    return {
      key: n > 1 ? `${each.heading} (${String(n)})` : each.heading,
      title: slice(each.line, each.from + 1),
      text: slice(each.from + 1, marks[i + 1]?.line),
    };
  });
  const start = first.slice(above.length).trim();
  const rows = above.split("\n");
  const details = rows.filter(isDetail).join("\n");
  return {
    top: rows.filter((each) => !isDetail(each)).join("\n"),
    parts: [
      ...(details ? [{ key: DETAILS, title: null, text: `${TABLE}${details}` }] : []),
      ...(start ? [{ key: START, title: null, text: start }] : []),
      ...parts,
    ],
  };
}
const join = (top: string, [details, ...rest]: readonly Part[]): string => {
  if (details?.key !== DETAILS) return whole(top, details ? [details, ...rest] : rest);
  const rows = details.text.slice(TABLE.length);
  return whole(/\|\s*$/.test(top) ? `${top}\n${rows}` : `${top}\n\n${details.text}`, rest);
};
const whole = (top: string, parts: readonly Part[]) =>
  `${[top, ...parts.flatMap(({ title, text }) => [title ?? "", text])].filter(Boolean).join("\n\n")}\n`;

const LINK = /\[([^\][\n]{0,500})\]\([^()\n]{0,2000}\)/g;
const linked = (text: string) => text.includes("](");
/** Only what a reader would see, so the same words match however they were saved. */
const plain = (text: string, links = false) =>
  without(text, "<!--", "-->")
    .replace(/^\s*(?:```+|~~~+).*$/gm, "")
    .replace(/^\s*\|?[\s:|-]+\|?\s*$/gm, "")
    .replace(/^\s*(?:[-*+]|#{1,6})\s+/gm, "")
    .replace(links ? /$^/ : LINK, "$1")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[\\*_`|]/g, "")
    .replace(/\s+/g, "")
    .trim();
const same = (a: string | null | undefined, b: string | null | undefined) => {
  if (a == null || b == null) return a == b;
  // Word can lose where a link goes, but a new address in a file that has them is a change.
  const links = linked(a) && linked(b);
  return plain(a, links) === plain(b, links);
};

/** Blocks of a section, with a block of code as one. */
function blocks(text: string): string[] {
  const out: string[] = [];
  let now: string[] = [];
  let fence: string | null = null;
  const end = () => {
    if (now.length) out.push(now.join("\n").trimEnd());
    now = [];
  };
  for (const line of text.split(/\r?\n/)) {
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
  return out;
}
/** Their words, with the markup arch-desk had wherever the words are the same. */
function marked(text: string, had: string): string {
  const known = new Map(
    blocks(had).flatMap((each) => [
      [plain(each), each.trim()],
      [plain(each, true), each.trim()],
    ]),
  );
  const drawn = /```\s*mermaid/.test(had);
  return blocks(text)
    .map((each) => {
      const kept = known.get(plain(each, linked(each)));
      // Word keeps a diagram's text, but not that it's a diagram.
      return (
        kept ??
        (drawn
          ? each
              .trim()
              .replace(
                /^```[ \t]*\n(?=\s*(?:flowchart|graph|sequenceDiagram|C4\w+|erDiagram|stateDiagram)\b)/,
                "```mermaid\n",
              )
          : each.trim())
      );
    })
    .join("\n\n");
}

/** What the second one says differently, in its own order, with what's gone at the end. */
export function changesBetween(before: string, after: string): SectionChange[] {
  const was = split(withoutCopyFacts(before)).parts;
  const is = split(withoutCopyFacts(after)).parts;
  const old = new Map(was.map((each) => [each.key, each.text]));
  const now = new Set(is.map((each) => each.key));
  return [
    ...is
      .filter((each) => !same(old.get(each.key), each.text))
      .map(({ key, text }) => ({ heading: key, before: old.get(key) ?? null, after: text })),
    ...was
      .filter((each) => !now.has(each.key))
      .map(({ key, text }) => ({ heading: key, before: text, after: null })),
  ];
}

/** The document with one section saying this, or gone when it's null. A new one goes after `behind`. */
export function sectionSet(
  text: string,
  heading: string,
  words: string | null,
  behind: string | null = null,
): string {
  const { top, parts } = split(text);
  const at = parts.findIndex((each) => each.key === heading);
  const own = parts[at];
  if (words === null) return own ? join(top, parts.toSpliced(at, 1)) : text;
  if (own) return join(top, parts.toSpliced(at, 1, { ...own, text: words }));
  const first = [DETAILS, START].includes(heading);
  const part = { key: heading, title: first ? null : `## ${heading}`, text: words };
  const after = behind === null ? -1 : parts.findIndex((each) => each.key === behind);
  const lead = heading === START && parts[0]?.key === DETAILS ? 1 : 0;
  return join(top, parts.toSpliced(first ? lead : after < 0 ? parts.length : after + 1, 0, part));
}

/** What one section says now, or null when it isn't there. */
export const sectionText = (text: string, heading: string): string | null =>
  split(text).parts.find((each) => each.key === heading)?.text ?? null;

/**
 * An edited copy put back into the latest version. `base` is the version it was copied from. Only
 * what they changed goes in, so what others have changed since stays.
 */
export function lineUp(
  base: string,
  copy: string,
  latest: string,
): { text: string; changes: CopyChange[] } {
  const order = split(withoutCopyFacts(copy)).parts.map((each) => each.key);
  let text = latest;
  const changes = changesBetween(base, copy).flatMap((each): CopyChange[] => {
    const now = sectionText(latest, each.heading);
    const after = each.after === null ? null : marked(each.after, now ?? each.before ?? "");
    // Someone has made the same change since.
    if (same(now, after)) return [];
    text = sectionSet(text, each.heading, after, order[order.indexOf(each.heading) - 1] ?? null);
    return [{ ...each, after, now, clash: !same(each.before, now) }];
  });
  return { text, changes };
}

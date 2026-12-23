import { headings } from "./intake.ts";
import type { DesignFile } from "./intake.ts";

// How a document is marked, such as "Confidential" in its page header. Most of a bank's documents
// are marked something, so a marking alone stops nothing. An administrator sets the highest one that
// may go to the AI.

export const MARKINGS = ["public", "internal", "confidential", "restricted"] as const;
export type Marking = (typeof MARKINGS)[number];
export const MARKING_WORDS: Record<Marking, string> = {
  public: "Public",
  internal: "Internal",
  confidential: "Confidential",
  restricted: "Restricted",
};

/** What people and governments write, by the level it counts as. */
const MEANS: Record<Marking, readonly string[]> = {
  restricted: [
    "restricted",
    "highly restricted",
    "highly confidential",
    "strictly confidential",
    "most confidential",
    "secret",
    "top secret",
    "protected",
  ],
  confidential: [
    "confidential",
    "commercial in confidence",
    "in confidence",
    "sensitive",
    "official sensitive",
  ],
  internal: ["internal", "internal use", "internal use only", "internal only", "official"],
  public: ["public", "unclassified"],
};
const LEVEL = new Map(
  MARKINGS.flatMap((level) => MEANS[level].map((words) => [words, level] as const)),
);

const plain = (words: string) =>
  words
    .toLowerCase()
    .replace(/[^a-z]+/g, " ")
    .trim();
/** The level these words mean when they're all there is, such as "OFFICIAL: Sensitive". */
const levelOf = (words: string): Marking | undefined => LEVEL.get(plain(words.slice(0, 60)));

const LABEL =
  /^[\s|>*_#-]*(?<whose>(?:document|security|information|data)\s+)?(?:classification|sensitivity|marking)(?:\s+level)?[\s*_]*[:|=-][\s*_]*(?<is>[A-Za-z][A-Za-z:/ -]{2,40}?)[\s|*_]*$/i;

const SAID =
  /\bthis (?:document|design|file|paper|report) is (?:classified|marked|rated|treated)(?: as)? ["'“‘]?(?<is>(?:(?:top|highly|strictly|most|commercial|in|official)[ :-]+){0,2}[a-z]+)/gi;

/** One line of a page's header or footer, which can hold a page number and more. */
const inEdge = (line: string): Marking[] =>
  line.split(/[|•·–—\t]|\/\/| - |\s{2,}/).flatMap((part) => {
    const level = levelOf(LABEL.exec(part)?.groups?.is ?? part) ?? endsWith(part);
    return level ? [level] : [];
  });
/** "Example Bank Confidential" in a header is a marking. In a sentence it might not be. */
const endsWith = (part: string): Marking | undefined => {
  const words = plain(part).split(" ");
  return words.length > 1 && words.length <= 5
    ? (LEVEL.get(words.slice(-2).join(" ")) ?? LEVEL.get(words.at(-1) ?? ""))
    : undefined;
};

/** Before the second heading, a line that gives a classification is about the document. */
function inText(text: string): Marking[] {
  const lines = text.split(/\r?\n/);
  const front = headings(lines)[1]?.line ?? lines.length;
  const said = [...text.matchAll(SAID)].flatMap((match) => levelOf(match.groups?.is ?? "") ?? []);
  const lined = lines.flatMap((line, i) => {
    if (line.length > 120) return [];
    const alone = /[|]/.test(line) ? undefined : levelOf(line.split(/\/\/|,/)[0] ?? line);
    // In capitals or bold it's a stamp. A plain "Internal" could be an answer to anything.
    if (alone && (i < front || /^[^a-z]+$/.test(line) || /^\s*(\*\*|__).*\1\s*$/.test(line))) {
      return [alone];
    }
    // "Example Bank: Highly Confidential" at the very top.
    if (i < 3 && line.length < 60 && /^[^.|]*:[^.|]*$/.test(line)) {
      const level = levelOf(line.slice(line.indexOf(":") + 1));
      if (level) return [level];
    }
    const label = LABEL.exec(line)?.groups;
    const level = label?.is && (i < front || label.whose) ? levelOf(label.is) : undefined;
    return level ? [level] : [];
  });
  return [...said, ...lined];
}

export const above = (one: Marking, other: Marking): boolean =>
  MARKINGS.indexOf(one) > MARKINGS.indexOf(other);

/** The highest marking on any of these files, or null when none has one. */
export function markingOf(files: readonly Pick<DesignFile, "text" | "edges">[]): Marking | null {
  const all = files.flatMap((file) => [
    ...(file.edges ?? []).flatMap(inEdge),
    ...inText(file.text),
  ]);
  return all.reduce<Marking | null>((top, each) => (!top || above(each, top) ? each : top), null);
}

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

/** Who may read it, or where it may go, said in place of a level. */
const WHO: readonly (readonly [Marking, RegExp])[] = [
  [
    "restricted",
    /^(?:for )?(?:the )?(?:board(?: members?)?|directors?|executives?|named (?:people|recipients?|persons?)|addressees?|recipients?|your|legal team|need[ -]to[ -]know)(?: and \w+)?(?:'s)? (?:eyes )?only\b/i,
  ],
  ["restricted", /^(?:for )?(?:\w+(?:'s)? ){0,3}eyes only\b/i],
  ["restricted", /^TLP ?: ?(?:RED|AMBER\+STRICT)\b/i],
  [
    "restricted",
    /^(?:subject to )?legal(?:ly)?(?: professional)? privileged?\b|^market[ -]sensitive\b|^embargoed\b/i,
  ],
  [
    "restricted",
    /^(?:strictly )?(?:not (?:for|to be)|do not|must not be|no) (?:any )?(?:onward |further |wider |external )?(?:distribut\w{1,4}|circulat\w{1,4}|forward(?:ed|ing)?|shar(?:e|ed|ing)|cop(?:y|ied|ying)|disclos\w{1,4}|release)\b/i,
  ],
  ["confidential", /^TLP ?: ?AMBER\b/i],
  ["internal", /^TLP ?: ?GREEN\b|^(?:for )?(?:staff|employees) only\b/i],
];
const whoMay = (line: string): Marking | undefined => {
  const words = line.replace(/^[\s|>*_#[(-]+/, "");
  // A stamp is short. "Do not forward these emails to the queue" is a design's own sentence.
  if (words.length > 70) return undefined;
  return WHO.find(
    ([level, shape]) =>
      shape.test(words) &&
      (level !== "restricted" ||
        !/\b(?:to|if|unless|when|until|these|those|any|messages?|events?|requests?|records?|data)\b/i.test(
          words,
        )),
  )?.[0];
};
/** "Parcel tracker RESTRICTED.md": a level at either end of a file's name, set apart from it. */
const inName = (name: string): Marking[] => {
  const words = name.replace(/\.[a-z]{1,8}$/i, "").trim();
  const ends = [
    /(?:^|[\s_.([-])((?:[A-Z]{2,}[ _-]){0,2}[A-Z]{6,})[)\]\s_-]*$/.exec(words)?.[1],
    /^[([]?((?:[A-Z]{2,}[ _-]){0,2}[A-Z]{6,})(?=[)\]\s_-])/.exec(words)?.[1],
    /[([]([A-Za-z][A-Za-z -]{4,30})[)\]]\s*$/.exec(words)?.[1],
    /\s[-–—_]\s?([A-Za-z][A-Za-z -]{4,30})$/.exec(words)?.[1],
  ];
  return ends.flatMap((each) => {
    const level = each ? (levelOf(each) ?? endsWith(each)) : undefined;
    return level ? [level] : [];
  });
};

const LABEL =
  /^[\s|>*_#-]*(?<whose>(?:document|security|information|data)\s+)?(?:classification|sensitivity|marking)(?:\s+level)?[\s*_]*[:|=-][\s*_]*(?<is>[A-Za-z][A-Za-z:/ -]{2,40}?)[\s|*_]*$/i;

const SAID =
  /\bthis (?:document|design|file|paper|report) is (?:classified|marked|rated|treated)(?: as)? ["'“‘]?(?<is>(?:(?:top|highly|strictly|most|commercial|in|official)[ :-]+){0,2}[a-z]+)/gi;

/** "It's one above Confidential", with no label. */
const RANKED =
  /\b(?:this|it|the) ?(?:document|design|file|paper|report)?(?: is| sits| falls| belongs|'s)\b[^\n.]{0,40}\b(?:(?:top|highest|most (?:sensitive|secret|protected)|strictest)\s(?:tier|class|level|classification|category|marking|band)|(?:(?:one|a) (?:level|step|class|tier )?\s?)?(?:above|higher than|over) ["'“]?confidential)\b/i;

/** One line of a page's header or footer, which can hold a page number and more. */
const inEdge = (line: string): Marking[] =>
  line.split(/[|•·–—\t]|\/\/| - |\s{2,}/).flatMap((part) => {
    const level =
      levelOf(LABEL.exec(part)?.groups?.is ?? part) ?? whoMay(part.trim()) ?? endsWith(part);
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
  if (RANKED.test(text)) said.push("restricted");
  const lined = lines.flatMap((line, i) => {
    if (line.length > 120) return [];
    const who = whoMay(line);
    if (who) return [who];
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
export function markingOf(
  files: readonly (Pick<DesignFile, "text" | "edges"> & { name?: string })[],
): Marking | null {
  const all = files.flatMap((file) => [
    ...inName(file.name ?? ""),
    ...(file.edges ?? []).flatMap(inEdge),
    ...inText(file.text),
  ]);
  return all.reduce<Marking | null>((top, each) => (!top || above(each, top) ? each : top), null);
}

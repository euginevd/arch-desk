import type { Coverage, Rule, RuleRow, Standards } from "../../api";

export const TYPE: Record<Rule["type"], { one: string; many: string }> = {
  principle: { one: "Principle", many: "Principles" },
  standard: { one: "Standard", many: "Standards" },
  pattern: { one: "Pattern", many: "Patterns" },
};

/** The order they always come in: what we believe, what we ask for, then how to do it. */
export const TYPES: readonly Rule["type"][] = ["principle", "standard", "pattern"];

/** "1 rule", "2 rules". */
export const count = (n: number, one: string, many = `${one}s`) =>
  `${String(n)} ${n === 1 ? one : many}`;

/** What a new version does, such as "2 rules added, 1 changed, 1 removed". */
export function changed({
  added,
  changed,
  removed,
}: Record<"added" | "changed" | "removed", number>): string {
  const parts = [
    { n: added, what: "added" },
    { n: changed, what: "changed" },
    { n: removed, what: "removed" },
  ].filter(({ n }) => n > 0);
  if (!parts.length) return "No rule is different";
  return parts
    .map(({ n, what }, at) => `${at === 0 ? count(n, "rule") : String(n)} ${what}`)
    .join(", ");
}

/** Each topic, and the words in a rule's name or text that put it there. The first that fits wins. */
const BY_WORDS: readonly [topic: string, words: RegExp][] = [
  ["AI", /\b(agents?|ai|models?)\b/i],
  ["Access", /sign.?in|login|identit|\baccess\b|long-lived/i],
  ["Data", /\b(data|encrypt\w*|keys?|label\w*|records?|class)\b/i],
  ["Network and hosting", /network|private|internet|cloud|region|production|\bprod\b/i],
  ["Building and change", /\b(change\w*|merge\w*|code|librar\w*|build)\b/i],
  [
    "Running and recovery",
    /\b(logs?|alerts?|incident|backups?|budget|speed|recover\w*|fail\w*)\b/i,
  ],
  ["Suppliers", /supplier|vendor|third.part/i],
];
export const topicOf = ({ name, text }: Pick<RuleRow, "name" | "text">): string =>
  BY_WORDS.find(([, words]) => words.test(name))?.[0] ??
  BY_WORDS.find(([, words]) => words.test(text))?.[0] ??
  "Everything else";
export const TOPICS: readonly string[] = [...BY_WORDS.map(([topic]) => topic), "Everything else"];

/** Findings in this many designs is a pattern, and not one team's slip. */
export const RECURS = 2;

/** How a rule can have come out of the reviews that had it. Each is a filter too. */
export const OUTCOMES: readonly {
  id: string;
  name: string;
  has: (coverage: Coverage) => boolean;
}[] = [
  { id: "recurring", name: "Recurring non-compliance", has: (c) => c.designs >= RECURS },
  { id: "non-compliant", name: "Non-compliant", has: (c) => c.nonCompliant > 0 },
  { id: "compliant", name: "Compliant", has: (c) => c.compliant > 0 },
  { id: "unclear", name: "Unclear from the design", has: (c) => c.unclear > 0 },
  { id: "not-assessed", name: "Not assessed", has: (c) => c.supplied === 0 || c.notAssessed > 0 },
];

/** Reviews that gave an answer on it, whatever the answer was. */
export const assessed = ({ supplied, notAssessed }: Coverage) => supplied - notAssessed;

/** The outcomes with a count, such as "2 compliant, 1 non-compliant". */
export const outcomes = (coverage: Coverage): string =>
  [
    { n: coverage.compliant, what: "compliant" },
    { n: coverage.nonCompliant, what: "non-compliant" },
    { n: coverage.unclear, what: "unclear from the design" },
    { n: coverage.notAssessed, what: "not assessed" },
  ]
    .filter(({ n }) => n > 0)
    .map(({ n, what }) => `${String(n)} ${what}`)
    .join(", ");

/** The first characters of a commit, the way Git shows them. */
export const short = (commit: string) => commit.slice(0, 7);

/** How the last sync went. "Synced" is only said of a sync that worked. */
export function syncState({
  lastSyncedAt,
  lastProblem,
  waiting,
}: Pick<Standards, "lastSyncedAt" | "lastProblem" | "waiting">): {
  tone: "good" | "warn" | "info" | "neutral";
  says: string;
} {
  if (lastProblem) return { tone: "warn", says: "Last sync failed" };
  if (!lastSyncedAt) return { tone: "neutral", says: "Not synced yet" };
  if (waiting) return { tone: "info", says: "New version waiting" };
  return { tone: "good", says: "Synced" };
}

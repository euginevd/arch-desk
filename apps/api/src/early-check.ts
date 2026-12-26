import type { LibraryPage, Rule, System } from "@arch-desk/schemas";

// The early architecture check (docs/ideas.md): what an idea could reuse, which rules are likely to
// apply, and who has to approve it. Plain code, with no AI model. It compares the idea's words with
// the organisation's own systems, blueprints and rules, so everything on the page is something they
// wrote, and says where it came from. The sponsor reads it, and backs the idea or doesn't.

export const ANSWERS = {
  cost: ["under-50k", "50k-500k", "over-500k", "unknown"],
  data: ["none", "internal", "personal", "sensitive", "unknown"],
  reliedOnBy: ["team", "organisation", "customers", "unknown"],
} as const;
export type Answers = { [K in keyof typeof ANSWERS]?: (typeof ANSWERS)[K][number] | undefined };

export interface Reuse {
  /** Its place in the page. */
  id: string;
  kind: "system" | "design" | "blueprint";
  name: string;
  about: string | null;
  owner: string | null;
  lifecycle: string | null;
  /** The file it's in, or the signed design's id. */
  source: string;
  /** The words it shares with the idea, which is why it's here. */
  because: string[];
}
export interface AppliesRule {
  id: string;
  name: string;
  owner: string;
  text: string;
  /** For a rule that's a must: what would fail it. */
  blocks: string | null;
  source: string;
  because: string[];
}
export type ReviewSize = "light" | "full";
export interface Path {
  review: ReviewSize;
  /** Why it needs that much. */
  why: string[];
  steps: { who: string; does: string }[];
}
export interface IdeaPage {
  reuse: Reuse[];
  rules: AppliesRule[];
  /** Null until the questions are answered. */
  path: Path | null;
}

const MOST = { reuse: 4, rules: 6 };
/** Words that say nothing about what an idea is for. */
const COMMON = new Set(
  (
    "a able about across after all also an and any are as at be because been before being between both but by can could " +
    "do does each every for from get give gives has have help helps how i if in into is it its just like make makes " +
    "many may more most need needs new no not of on one only or other our out over people so some such than that the " +
    "their them then there these they thing things this those through to too tool up us use used uses using want was " +
    "way we were what when where which while who why will with work would you your idea system systems build"
  ).split(" "),
);
const stem = (word: string) =>
  word.length < 5
    ? word.replace(/([^s])s$/, "$1")
    : word
        .replace(/ies$/, "y")
        .replace(/(ing|ed)$/, "")
        .replace(/([^s])s$/, "$1");

/** Each word that means something, by its stem, with how it was written. */
function wordsOf(text: string): Map<string, string> {
  const found = new Map<string, string>();
  for (const word of text.toLowerCase().match(/[a-z][a-z'’]*/g) ?? []) {
    const plain = word.replace(/['’].*$/, "");
    if ((plain.length < 3 && plain !== "ai") || COMMON.has(plain)) continue;
    const key = stem(plain);
    if (!found.has(key)) found.set(key, plain);
  }
  return found;
}

interface Candidate<T> {
  item: T;
  name: string;
  text: string;
}

/** The closest few. A rare word counts for more, and so does one in the name. */
function closest<T>(idea: Map<string, string>, all: readonly Candidate<T>[], most: number) {
  const read = all.map((each) => ({
    ...each,
    names: wordsOf(each.name),
    texts: wordsOf(`${each.name} ${each.text}`),
  }));
  const rarity = (word: string) =>
    Math.log(1 + all.length / (1 + read.filter(({ texts }) => texts.has(word)).length));
  const scored = read
    .map(({ item, names, texts }) => {
      const shared = [...idea.keys()].filter((word) => texts.has(word));
      const score = shared.reduce((n, word) => n + rarity(word) * (names.has(word) ? 2 : 1), 0);
      const because = shared
        .sort((a, b) => rarity(b) - rarity(a))
        .slice(0, 4)
        .map((word) => idea.get(word) ?? word);
      // One shared word is chance, unless it's what the thing is called.
      const enough = shared.length > 1 || shared.some((word) => names.has(word));
      return { item, because, score: enough ? score : 0 };
    })
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score);
  const best = scored[0]?.score ?? 0;
  return scored.filter(({ score }) => score >= best * 0.4).slice(0, most);
}

/** Markdown as plain words: a link keeps its label. */
const plain = (text: string) =>
  text
    .replace(/\[([^\]]+)\]\([^)\s]*\)/g, "$1")
    .replace(/[*`]/g, "")
    .replace(/\s+/g, " ")
    .trim();
/** What it says first, in two sentences at most. The numbered steps and the links are in the rule. */
const brief = (text: string) => {
  const first = plain(text)
    .replace(/^\d+\. /, "")
    .replace(/ (?:\d+\.|Meets:|See also:) .*$/, "");
  return first
    .split(/(?<=[.!?]) /)
    .slice(0, 2)
    .join(" ");
};

const AI = /\b(ai|assistants?|chat ?bots?|agents?|copilot|language models?|machine learning)\b/i;

export interface Known {
  systems: readonly System[];
  pages: readonly LibraryPage[];
  rules: readonly Rule[];
}

export function earlyCheck(words: string, answers: Answers, known: Known): IdeaPage {
  const usesAi = AI.test(words);
  const idea = wordsOf(words);

  const systems = known.systems
    .filter(({ lifecycle }) => lifecycle !== "retired")
    .map((each): Candidate<Omit<Reuse, "because">> => {
      const kind = each.path === null ? "design" : "system";
      return {
        item: {
          ...{ id: `${kind}:${each.code}`, kind, name: each.name },
          ...{
            about: each.about && brief(each.about),
            owner: each.owner,
            lifecycle: kind === "design" ? null : each.lifecycle,
            source: each.path ?? each.code,
          },
        },
        name: each.name,
        text: each.about ?? "",
      };
    });
  const blueprints = known.pages
    .filter(({ kind }) => kind === "blueprint")
    .map((each): Candidate<Omit<Reuse, "because">> => ({
      item: {
        ...{ id: `blueprint:${each.id}`, kind: "blueprint", name: each.name },
        ...{ about: brief(each.about), owner: null, lifecycle: null, source: each.path },
      },
      name: each.name,
      text: `${each.about} ${each.text}`,
    }));
  const reuse = closest(idea, [...systems, ...blueprints], MOST.reuse).map(
    ({ item, because }): Reuse => ({ ...item, because }),
  );

  // What they answered brings in rules their own words may not.
  const personal = answers.data === "personal" || answers.data === "sensitive";
  const implied = [
    ...(usesAi ? ["ai agent model"] : []),
    ...(personal ? ["personal customer data privacy"] : []),
    ...(answers.reliedOnBy === "customers" ? ["customer"] : []),
  ].join(" ");
  const rules = closest(
    wordsOf(`${words} ${implied}`),
    known.rules.map((rule) => ({
      item: rule,
      name: rule.name,
      text: [rule.text, rule.why, rule.passes, rule.fails, rule.forProject ?? ""].join(" "),
    })),
    MOST.rules,
  ).map(({ item, because }): AppliesRule => ({
    ...{
      id: item.id,
      name: item.name,
      owner: item.owner,
      text: brief(item.text),
      source: item.path,
    },
    blocks: item.strength === "must" ? plain(item.fails) : null,
    because,
  }));
  return { reuse, rules, path: pathFor(answers, rules, usesAi) };
}

function pathFor(answers: Answers, rules: readonly AppliesRule[], usesAi: boolean): Path | null {
  const { cost, data, reliedOnBy } = answers;
  if (!cost || !data || !reliedOnBy) return null;
  const why = [
    ...(usesAi ? ["It sounds like it uses AI."] : []),
    ...(data === "personal" || data === "sensitive" ? ["It touches people's information."] : []),
    ...(reliedOnBy === "customers" ? ["Customers would rely on it."] : []),
    ...(cost === "over-500k" ? ["It could cost more than $500,000."] : []),
    ...(data === "unknown" ? ["Nobody knows yet what data it touches."] : []),
  ];
  const review = why.length ? "full" : "light";
  const owners = new Map<string, string[]>();
  for (const { owner, id, blocks } of rules) {
    if (blocks) owners.set(owner, [...(owners.get(owner) ?? []), id]);
  }
  return {
    review,
    why: why.length ? why : ["It's for staff, with no personal information and a small cost."],
    steps: [
      { who: "Your sponsor", does: "Backs the idea, or doesn't. That's the next step." },
      { who: "The architecture review board", does: "Agrees to buy it or build it." },
      { who: "Whoever approves the money", does: "Approves the business case." },
      ...[...owners].map(([who, ids]) => ({
        who,
        does: `Owns ${ids.join(", ")}. Talk to them before it's designed.`,
      })),
      { who: "A reviewer", does: `Signs the design, after a ${review} design review.` },
      ...(usesAi ? [{ who: "A reviewer", does: "Signs the go-live, once it's been tested." }] : []),
    ],
  };
}

import type { LibraryPage, Rule, System } from "@arch-desk/schemas";

// The early architecture check (docs/requests.md): what a request could reuse, which rules are likely to
// apply, and who has to approve it. Plain code, with no AI model, whoever fills in the answers. It compares the request's words with
// the organisation's own systems, blueprints and rules, so everything on the page is something they
// wrote, and says where it came from. The sponsor reads it, and backs the request or doesn't.

/** What kind of request it is. The check is the same for each, and only the questions change. */
export const KINDS = ["new", "upgrade", "tool", "service", "replacement"] as const;
export type Kind = (typeof KINDS)[number];

export const ANSWERS = {
  cost: ["under-50k", "50k-500k", "over-500k", "unknown"],
  data: ["none", "internal", "personal", "sensitive", "unknown"],
  reliedOnBy: ["team", "organisation", "customers", "unknown"],
  change: ["version", "features", "data", "place", "unknown"],
  vendor: ["known", "new", "unknown"],
} as const;
export type Answers = { [K in keyof typeof ANSWERS]?: (typeof ANSWERS)[K][number] | undefined };

/** The kind, from the words alone. It's a guess, until the desk has read them or nobody else will. */
export const guessKind = (words: string): Kind =>
  /\b(replac\w*|retir\w*)\b/i.test(words)
    ? "replacement"
    : /\b(upgrad\w*|(newer|newest|latest|next) version)\b/i.test(words)
      ? "upgrade"
      : /\b(buy|buying|purchas\w*|licen[cs]\w*|vendor|tool)\b/i.test(words)
        ? "tool"
        : "new";

/** The three questions each kind is asked. An upgrade says what's changing, and a tool who sells it. */
const USUAL = ["cost", "data", "reliedOnBy"] as const;
export const ASKS: Record<Kind, readonly (keyof Answers)[]> = {
  new: USUAL,
  upgrade: ["cost", "change", "reliedOnBy"],
  tool: ["cost", "data", "vendor"],
  service: USUAL,
  replacement: USUAL,
};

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
  /** The words it shares with the request, which is why it's here. */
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
export type Size = "small" | "medium" | "large";
/** Someone's earlier request, with who asked and how it went. Never what they wrote. */
export interface Past {
  id: string;
  kind: Kind;
  by: string;
  at: string;
  outcome: "waiting" | "reused" | "go-ahead" | "use-existing" | "not-now";
  /** The words this request shares with it. */
  because: string[];
}
export interface Path {
  /** Roughly how big it is, so the sponsor knows what they're backing. */
  size: Size;
  sizeWhy: string;
  review: ReviewSize;
  /** Why it needs that much. */
  why: string[];
  steps: { who: string; does: string }[];
}
export interface CheckPage {
  duplicates: Past[];
  reuse: Reuse[];
  rules: AppliesRule[];
  /** Null until the questions are answered. */
  path: Path | null;
}

const MOST = { duplicates: 3, reuse: 4, rules: 6 };
/** Words that say nothing about what a request is for. */
const COMMON = new Set(
  (
    "a able about across after all also an and any are as at be because been before being between both but by can could " +
    "do does each every for from get give gives has have help helps how i if in into is it its just like make makes " +
    "many may more most need needs new no not of on one only or other our out over people so some such than that the " +
    "their them then there these they thing things this those through to too tool up us use used uses using want was " +
    "way we were what when where which while who why will with work would you your request system systems build upgrade " +
    "replace replacement buy come comes go goes going take takes took day days week month year time times hour minute " +
    "lot lots most much every each still problem wait"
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
function closest<T>(request: Map<string, string>, all: readonly Candidate<T>[], most: number) {
  const read = all.map((each) => ({
    ...each,
    names: wordsOf(each.name),
    texts: wordsOf(`${each.name} ${each.text}`),
  }));
  const rarity = (word: string) =>
    Math.log(1 + all.length / (1 + read.filter(({ texts }) => texts.has(word)).length));
  const scored = read
    .map(({ item, names, texts }) => {
      const shared = [...request.keys()].filter((word) => texts.has(word));
      const score = shared.reduce((n, word) => n + rarity(word) * (names.has(word) ? 2 : 1), 0);
      const because = shared
        .sort((a, b) => rarity(b) - rarity(a))
        .slice(0, 4)
        .map((word) => request.get(word) ?? word);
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
  /** Every request that has left its author, newest first. */
  past: readonly (Omit<Past, "because"> & { words: string })[];
  systems: readonly System[];
  pages: readonly LibraryPage[];
  rules: readonly Rule[];
}

/**
 * Earlier requests for much the same thing. Two shared words can be chance, so they have to be a good
 * part of the shorter one too.
 */
function duplicatesOf(request: Map<string, string>, past: Known["past"]): Past[] {
  return past
    .map(({ words, ...each }) => {
      const theirs = wordsOf(words);
      const shared = [...request.keys()].filter((word) => theirs.has(word));
      const part = shared.length / Math.max(1, Math.min(request.size, theirs.size));
      const because = shared.slice(0, 4).map((word) => request.get(word) ?? word);
      return { each: { ...each, because }, part: shared.length > 1 ? part : 0 };
    })
    .filter(({ part }) => part >= 0.4)
    .sort((a, b) => b.part - a.part)
    .slice(0, MOST.duplicates)
    .map(({ each }) => each);
}

/** From the cost, and who'd feel it. A cost nobody knows is never small. */
function sizeFor({ cost, reliedOnBy }: Answers): Pick<Path, "size" | "sizeWhy"> {
  if (cost === "over-500k") return { size: "large", sizeWhy: "It could cost more than $500,000." };
  if (reliedOnBy === "customers") return { size: "large", sizeWhy: "Customers would rely on it." };
  if (cost === "unknown") return { size: "medium", sizeWhy: "Nobody knows the cost yet." };
  if (cost === "50k-500k") return { size: "medium", sizeWhy: "It could cost up to $500,000." };
  return reliedOnBy === "organisation"
    ? { size: "medium", sizeWhy: "Staff in many teams would rely on it." }
    : { size: "small", sizeWhy: "It would cost less than $50,000." };
}

export function earlyCheck(
  { words, kind }: { words: string; kind: Kind },
  answers: Answers,
  known: Known,
): CheckPage {
  const usesAi = AI.test(words);
  const request = wordsOf(words);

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
  const reuse = closest(request, [...systems, ...blueprints], MOST.reuse).map(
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
  return {
    duplicates: duplicatesOf(request, known.past),
    reuse,
    rules,
    path: pathFor(kind, answers, rules, usesAi),
  };
}

function pathFor(
  kind: Kind,
  answers: Answers,
  rules: readonly AppliesRule[],
  usesAi: boolean,
): Path | null {
  if (ASKS[kind].some((key) => !answers[key])) return null;
  const { cost, data, reliedOnBy, change, vendor } = answers;
  const why = [
    ...(usesAi ? ["It sounds like it uses AI."] : []),
    ...(data === "personal" || data === "sensitive" ? ["It touches people's information."] : []),
    ...(reliedOnBy === "customers" ? ["Customers would rely on it."] : []),
    ...(cost === "over-500k" ? ["It could cost more than $500,000."] : []),
    ...(data === "unknown" ? ["Nobody knows yet what data it touches."] : []),
    ...(change === "data" ? ["It would hold or share more information."] : []),
    ...(change === "place" ? ["It would run somewhere else."] : []),
    ...(change === "unknown" ? ["Nobody knows yet what's changing."] : []),
    ...(vendor === "new" ? ["The vendor is new here."] : []),
    ...(vendor === "unknown" ? ["Nobody has picked a vendor yet."] : []),
  ];
  const review = why.length ? "full" : "light";
  const owners = new Map<string, string[]>();
  for (const { owner, id, blocks } of rules) {
    if (blocks) owners.set(owner, [...(owners.get(owner) ?? []), id]);
  }
  return {
    ...sizeFor(answers),
    review,
    why: why.length ? why : ["Nothing in the answers calls for more."],
    steps: [
      { who: "Your sponsor", does: "Backs the request, or doesn't. That's the next step." },
      {
        who: "The architecture review board",
        does: "Agrees how to do it, such as buying it or building it.",
      },
      { who: "Whoever approves the money", does: "Approves the business case." },
      ...(vendor === "new" || vendor === "unknown"
        ? [
            {
              who: "Whoever checks new vendors",
              does: "Checks this one before anything is signed.",
            },
          ]
        : []),
      ...[...owners].map(([who, ids]) => ({
        who,
        does: `Owns ${ids.join(", ")}. Talk to them before it's designed.`,
      })),
      { who: "A reviewer", does: `Signs the design, after a ${review} design review.` },
      ...(usesAi ? [{ who: "A reviewer", does: "Signs the go-live, once it's been tested." }] : []),
    ],
  };
}

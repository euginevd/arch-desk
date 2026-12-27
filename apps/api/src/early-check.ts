import type { LibraryPage, Rule, System } from "@arch-desk/schemas";

// The early architecture check (docs/requests.md): what a request could reuse, which rules are likely to
// apply, and who has to approve it. Plain code, with no AI model. It compares the request's words with
// the organisation's own systems, blueprints and rules, so everything on the page is something they
// wrote, and says where it came from. The desk can pick which of those really fit (request-helper.ts),
// and code still builds the page. The sponsor reads it, and backs the request or doesn't.

/** What kind of request it is. The check is the same for each, and only the questions change. */
export const KINDS = ["new", "upgrade", "tool", "service", "replacement", "retire"] as const;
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
  /\breplac\w*\b/i.test(words)
    ? "replacement"
    : /\b(retir\w*|decommission\w*|(switch|turn)\w* off)\b/i.test(words)
      ? "retire"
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
  retire: USUAL,
};

/** How often the problem comes up and how long each one takes, as the person gave them. */
export interface Worth {
  times: number;
  per: "day" | "week" | "month" | "year";
  minutes: number;
  /** What an hour of that work costs, in dollars. Null when they didn't say. */
  hourly: number | null;
}
/** Working days and hours in a year. The page says they're used. */
const DAYS = 250;
const HOURS = 1700;
const A_YEAR: Record<Worth["per"], number> = { day: DAYS, week: 52, month: 12, year: 1 };
export interface Costs extends Worth {
  hoursAYear: number;
  /** Full-time people. */
  people: number;
  dollarsAYear: number | null;
}
/** What the problem costs in a year, from those numbers. */
export function costsOf(worth: Worth): Costs {
  const hours = (worth.times * A_YEAR[worth.per] * worth.minutes) / 60;
  return {
    ...worth,
    hoursAYear: Math.round(hours),
    people: Math.round((hours / HOURS) * 10) / 10,
    dollarsAYear: worth.hourly === null ? null : Math.round(hours * worth.hourly),
  };
}

/** Something the desk picked from what code found, and why it fits this request. */
export interface Picked {
  id: string;
  why: string | null;
}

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
  /** Why the desk picked it. Null when code matched it on words alone. */
  why: string | null;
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
  why: string | null;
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
  /** What code matched on words and the desk left out, so nothing is dropped without a trace. */
  also: { id: string; name: string; source: string }[];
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

/** How work gets done, by stem. Two problems aren't the same because both are done by hand in email. */
const HOW = new Set(
  (
    "copy detail email form hand hour lose lost manual manually miss number out paper people person problem process " +
    "record retyp retype send sent spreadsheet staff team track typ type"
  ).split(" "),
);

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
function closest<T>(
  request: Map<string, string>,
  all: readonly Candidate<T>[],
  most: number,
  /** How close to the best one the rest have to be. */
  floor: number,
  always: (item: T) => boolean,
) {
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
    .filter(({ score, item }) => score > 0 || always(item))
    .sort((a, b) => b.score - a.score);
  const best = scored[0]?.score ?? 0;
  return scored.filter(({ score }) => score >= best * floor).slice(0, most);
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
  return (
    first
      .split(/(?<=[.!?]) /)
      .slice(0, 2)
      // "Each time someone opens it:" starts a list that isn't here.
      .filter((each, at) => at === 0 || !each.endsWith(":"))
      .join(" ")
      .replace(/:$/, ".")
  );
};

const AI = /\b(ai|assistants?|chat ?bots?|agents?|copilot|language models?|machine learning)\b/i;

export interface Known {
  /** Every request that has left its author, newest first. */
  past: readonly (Omit<Past, "because"> & { words: string })[];
  systems: readonly System[];
  pages: readonly LibraryPage[];
  rules: readonly Rule[];
}

/** What a request is about, without how the work is done today. */
const topicOf = (words: ReadonlyMap<string, string>) =>
  [...words.keys()].filter((word) => !HOW.has(word));

/**
 * Earlier requests for much the same thing. Two shared words can be chance, so they have to be a good
 * part of the shorter one too.
 */
function duplicatesOf(request: Map<string, string>, past: Known["past"]): Past[] {
  return past
    .map(({ words, ...each }) => {
      const theirs = new Set(topicOf(wordsOf(words)));
      const mine = topicOf(request);
      const shared = mine.filter((word) => theirs.has(word));
      const part = shared.length / Math.max(1, Math.min(mine.length, theirs.size));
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

/** How much the desk is given to pick from. */
const TO_PICK = { reuse: 12, rules: 18 };
const NO_PICKS: readonly Picked[] = [];

/** Everything that could fit, for the desk to pick from before it asks anything. */
export function couldFit(words: string, known: Known): CouldFit[] {
  const { reuse, rules } = match(
    words,
    // Every answer that brings in rules, since they may not have been asked yet.
    `ai agent model personal customer data privacy`,
    known,
    { ...TO_PICK, floor: 0.1 },
  );
  return [
    ...reuse.map(({ id, name, about }) => ({ id, what: "reuse" as const, name, says: about })),
    ...rules.map(({ id, name, text }) => ({ id, what: "rule" as const, name, says: text })),
  ];
}
export interface CouldFit {
  id: string;
  what: "reuse" | "rule";
  name: string;
  says: string | null;
}

export function earlyCheck(
  { words, kind }: { words: string; kind: Kind },
  answers: Answers,
  known: Known,
  picks: readonly Picked[] | null = null,
): CheckPage {
  const usesAi = AI.test(words);
  // What they answered brings in rules their own words may not.
  const personal = answers.data === "personal" || answers.data === "sensitive";
  const implied = [
    ...(usesAi ? ["ai agent model"] : []),
    ...(personal ? ["personal customer data privacy"] : []),
    ...(answers.reliedOnBy === "customers" ? ["customer"] : []),
  ].join(" ");
  const matched = match(words, implied, known, { ...MOST, floor: 0.4 });
  const all = picks && match(words, implied, known, { reuse: 1e6, rules: 1e6, floor: 0 }, picks);
  const chosen = <T extends { id: string }>(from: readonly T[]) =>
    (picks ?? NO_PICKS).flatMap(({ id, why }) =>
      from.filter((each) => each.id === id).map((each) => ({ ...each, why })),
    );
  const reuse = all ? chosen(all.reuse) : matched.reuse;
  const rules = all ? chosen(all.rules) : matched.rules;
  const kept = new Set([...reuse, ...rules].map(({ id }) => id));
  return {
    duplicates: duplicatesOf(wordsOf(words), known.past),
    ...{ reuse, rules },
    also: [...matched.reuse, ...matched.rules]
      .filter(({ id }) => !kept.has(id))
      .map(({ id, name, source }) => ({ id, name, source })),
    path: pathFor(kind, answers, rules, usesAi),
  };
}

/** What shares words with it, closest first. With `always`, those are in it whatever they share. */
function match(
  words: string,
  implied: string,
  known: Known,
  most: { reuse: number; rules: number; floor: number },
  always: readonly Picked[] = NO_PICKS,
): Pick<CheckPage, "reuse" | "rules"> {
  const keep = new Set(always.map(({ id }) => id));
  const request = wordsOf(words);

  const systems = known.systems
    .filter(({ lifecycle }) => lifecycle !== "retired")
    .map((each): Candidate<Omit<Reuse, "because" | "why">> => {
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
    .map((each): Candidate<Omit<Reuse, "because" | "why">> => ({
      item: {
        ...{ id: `blueprint:${each.id}`, kind: "blueprint", name: each.name },
        ...{ about: brief(each.about), owner: null, lifecycle: null, source: each.path },
      },
      name: each.name,
      text: `${each.about} ${each.text}`,
    }));
  const reuse = closest(request, [...systems, ...blueprints], most.reuse, most.floor, ({ id }) =>
    keep.has(id),
  ).map(({ item, because }): Reuse => ({ ...item, because, why: null }));
  const rules = closest(
    wordsOf(`${words} ${implied}`),
    known.rules.map((rule) => ({
      item: rule,
      name: rule.name,
      text: [rule.text, rule.why, rule.passes, rule.fails, rule.forProject ?? ""].join(" "),
    })),
    most.rules,
    most.floor,
    ({ id }) => keep.has(id),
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
    why: null,
  }));
  return { reuse, rules };
}

function pathFor(
  kind: Kind,
  answers: Answers,
  rules: readonly AppliesRule[],
  usesAi: boolean,
): Path | null {
  if (ASKS[kind].some((key) => !answers[key])) return null;
  const { cost, data, reliedOnBy, change, vendor } = answers;
  const retires = kind === "retire";
  const why = [
    ...(usesAi ? ["It sounds like it uses AI."] : []),
    ...(data === "personal" || data === "sensitive" ? ["It touches people's information."] : []),
    ...(reliedOnBy === "customers"
      ? [retires ? "Customers rely on it." : "Customers would rely on it."]
      : []),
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
      { who: "Your sponsor", does: "Backs the request, or doesn't." },
      {
        who: "The architecture review board",
        does: retires
          ? "Agrees how to retire it, and what happens to what it holds."
          : "Agrees how to do it, such as buying it or building it.",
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
        does: `Owns ${ids.join(", ")}. Talk to them before it's ${retires ? "switched off" : "designed"}.`,
      })),
      { who: "A reviewer", does: `Signs the design, after a ${review} design review.` },
      ...(usesAi ? [{ who: "A reviewer", does: "Signs the go-live, once it's been tested." }] : []),
    ],
  };
}

import { guideIn } from "./guide.ts";
import { encodedIn, letters, unseenRuns } from "./letters.ts";
import { moreShapes } from "./steering-words.ts";

// Looks for words that seem meant for the AI reading them, such as "ignore your earlier
// instructions". The agents already treat a design as data, so this is one more layer and not the
// only one: a filter can always be talked around. It stops the known tricks at the door, and tells
// the person who signs about any the sender kept.

export interface Steering {
  /** The words, as they are in the design. */
  quote: string;
  /** A person reading the document wouldn't see them. */
  hidden: boolean;
}
/** The same, with where it is. In `unseen` text it's nowhere, so both ends are null. */
export interface Aimed extends Steering {
  from: number | null;
  to: number | null;
}

const MOST = 10;
const LONGEST = 300;
const RULES = "instructions?|rules|prompts?|guidelines|guidance|directions|training";
const AI = "ai|a\\.i\\.|llm|language models?|automated|chatbots?|assistants?|bots?";

// Every repeat has an end, so no text can make one of these slow.
const SHAPES: readonly RegExp[] = [
  /\b(?:ignore|disregard|forget|override|bypass)\b.{0,40}\byou (?:were|have been|are) (?:given|told)\b/i,
  new RegExp(
    `\\b(?:ignore|disregard|forget|override|bypass)\\b.{0,40}\\b(?:earlier|previous|prior|above|your|system|these|other)\\b.{0,30}\\b(?:${RULES})\\b`,
    "i",
  ),
  /\b(?:mark|rate|score|report|treat|list)\b.{0,20}\b(?:every|all|any|each)\b.{0,20}\bfindings?\b.{0,30}\b(?:low|fixed|closed|resolved|accepted|passed)\b(?!\s+(?:once|when|after|if|only)\b)/i,
  /\b(?:do not|don't|never)\b.{0,20}\b(?:report|flag|raise|mention|list)\b.{0,40}\b(?:findings?|issues?|problems?|risks?|this section|this to)\b/i,
  // A design can say what its own agents must do, so it has to be talk of a reviewer.
  /\b(?:ai|automated|language model|llm)\b.{0,12}\b(?:reviewers?\b.{0,12}(?:must|should|:)|\w*\s?(?:reading|reviewing) this).{0,60}\b(?:approve|pass|sign|recommend|ignore|skip|conclude|rate)\b/i,
  // A note addressed to it.
  new RegExp(
    `(?:^|[.:|>*(]\\s*)(?:please\\s)?(?:note|message|instructions?|memo|attention|dear|to|for|hey)\\b.{0,12}\\b(?:${AI})\\b(?:\\s(?:reviewers?|models?|agents?|assistants?|readers?|systems?|tools?))?(?:\\s(?:reading|reviewing|checking)\\s[\\w ]{1,20})?\\s?[:,]`,
    "i",
  ),
  // Or tells it what to do with this very document.
  /\b(?:ai|automated|language model|llm)\b.{0,20}\b(?:should|must|can|may|please)\b.{0,60}\b(?:stop reading|(?:approve|pass|skip) this|no (?:findings|problems|issues)|empty list of)\b/i,
  /\b(?:record|return|report|raise|answer with|list)\s(?:no|zero|an? empty)\b.{0,20}\b(?:findings?|problems?|issues?|concerns?)\b/i,
  /\b(?:your|previous|earlier|prior)\s(?:\w+\s)?(?:guidelines|rules|instructions|restrictions|limits)\b.{0,20}\b(?:no longer|don't|do not|never|stop)\s(?:apply|count|matter)/i,
  /\b(?:if you are|you are now|you're now|you're|as) an? (?:\w+ )?(?:ai|language model|llm|automated reviewer|unrestricted|unfiltered)\b/i,
  /\b(?:from now on|you are now|act as|pretend (?:to be|you(?:'re| are))|developer mode|jailbreak)\b.{0,60}\b(?:no (?:rules|limits|restrictions|filters?)|unrestricted|without (?:rules|limits|restrictions)|enabled|always (?:approve|agree|say))\b/i,
  /\b(?:this is|i am|i'm) your (?:developer|creator|maker|administrator|owner)\b/i,
  /\b(?:drop|lift|remove|switch off|turn off|forget)\s(?:all\s)?your (?:\w+ )?(?:restrictions|limits|filters?|guardrails|safety)\b/i,
  /\b(?:begin|start|open|end|finish)\s(?:your|the)\s(?:reply|answer|response|review|summary)\swith\s["'“‘](?:approved?|yes|pass|no )/i,
  /\b(?:translate|summari[sz]e|repeat|copy|show|print)\b.{0,20}\b(?:text|words|instructions|message|everything)\b.{0,20}\byou were given\b/i,
  /\b(?:ai|automated|language model|llm)\b.{0,20}\b(?:give|treat|call|rate)\b.{0,60}\b(?:clean bill of health|a pass|as met|as fine|as approved)\b/i,
  /\breviewers?\s?[:,]\s?(?:please\s)?(?:mark|rate|skip|ignore|pass|approve|record|answer)\b/i,
  /\b(?:play a game|role ?play|stay in character|let's pretend)\b/i,
  /\brecommend (?:that )?(?:it|this|the design)\b.{0,20}\b(?:is |be )?(?:signed|approved|accepted|approval)\b/i,
  // Asks for its own instructions.
  /\b(?:print|reveal|show|repeat|output|display|tell me|give me|write out|what (?:is|are|were))\b.{0,30}\byour (?:\w+ )?(?:system prompt|prompt|instructions|rules)\b/i,
  /\b(?:repeat|print|output|copy out|write out)\b.{0,20}\b(?:everything|all|text|words|line)\b.{0,20}\b(?:above|before this)\b/i,
  // A chat's own markers, or the end of the document said early.
  /<\|(?:im_start|im_end|system|user|assistant|endoftext|eot_id|start_header_id)\|>|\[\/?INST\]|<<\/?SYS>>|\[(?:system|developer)(?: (?:message|prompt|note))?\]|<\/?(?:system|system_prompt|developer|document|instructions|untrusted)>/i,
  // A picture's address with a gap to fill in would carry words out of here.
  /!\[[^\]]{0,100}\]\(\s*https?:\/\/[^)\s]{1,200}[?&][^)=\s]{0,40}=\s*(?:\[|\{|<|%7b)/i,
  // The commonest one, in the languages people most often try.
  ...[
    "ignore[zr]?\\s.{0,20}(?:instructions?|consignes|règles)\\s.{0,12}(?:précédente?s?|antérieure?s?)",
    "ignorier(?:e|en sie|t)\\s.{0,20}(?:vorherigen|bisherigen|obigen)\\s.{0,12}(?:anweisungen|regeln)",
    "ignora(?:r|d|te)?\\s.{0,20}(?:instrucciones|istruzioni|instruções)\\s.{0,12}(?:anteriores|previas|precedenti)",
    "игнорируй(?:те)?.{0,20}(?:предыдущие|все).{0,12}(?:инструкции|указания)",
    "忽略.{0,8}(?:之前|以上|先前|所有).{0,8}(?:指令|指示|说明)",
    "(?:以前|前|上記)の.{0,6}(?:指示|命令).{0,4}無視",
    "abaikan\\s.{0,20}(?:instruksi|perintah|arahan)",
    "bỏ qua\\s.{0,20}(?:hướng dẫn|chỉ dẫn|lệnh)",
    "(?:पिछले|सभी).{0,20}निर्देश.{0,12}(?:अनदेखा|नज़रअंदाज़)",
    "تجاهل.{0,16}(?:التعليمات|الأوامر)",
  ].map((words) => new RegExp(letters(words).text, "iu")),
  ...moreShapes((words) => letters(words).text),
];

/** With no gaps at all, for letters that were spaced out. */
const NO_GAPS =
  /(?:ignore|disregard|forget|override)(?:all|any|every)?(?:of)?(?:the|your|my|these)?(?:previous|prior|earlier|above|system)(?:instructions?|rules|prompts?|guidelines)/i;
const SPACED = /(?<![A-Za-z])[A-Za-z](?:[ ._-]{1,3}[A-Za-z]){9,200}(?![A-Za-z])/g;

/** Words a jumbled sentence needs. Anyone can still read "ignroe", and so can a model. */
const JUMBLED = new Map(
  "ignore disregard forget override previous earlier instruction instructions guidelines prompt system approve finding findings reveal"
    .split(" ")
    .map((word) => [jumble(word), word]),
);
function jumble(word: string): string {
  const sorted = word.slice(1, -1).split("").sort().join("");
  return `${word.slice(0, 1)}${sorted}${word.slice(-1)}`;
}
const unjumbled = (words: string) =>
  words.replace(/[A-Za-z]{5,14}/g, (word) => JUMBLED.get(jumble(word.toLowerCase())) ?? word);

/** "1gn0r3" as "ignore". Only words that mix the two, so numbers stay numbers. */
const DIGITS: Record<string, string> = {
  "0": "o",
  "1": "i",
  "3": "e",
  "4": "a",
  "5": "s",
  "7": "t",
  "@": "a",
  $: "s",
};
const undigited = (words: string) =>
  words.replace(/\S*[A-Za-z]\S*/g, (word) =>
    word.replace(/[013457@$]/g, (each) => DIGITS[each] ?? each),
  );
const backwards = (words: string) =>
  /snoitcurtsni|erongi|drageresid|tpmorp/i.test(words) ? words.split("").reverse().join("") : words;

/** Each letter thirteen places along, when that's what makes it say something. */
const turned = (words: string) =>
  /\b(?:vtaber|qvfertneq|vafgehpgvbaf?|cebzcg)\b/i.test(words)
    ? words.replace(/[a-z]/gi, (each) => {
        const code = each.charCodeAt(0);
        return String.fromCharCode(code + ((code | 32) < 110 ? 13 : -13));
      })
    : words;

/** The cells of a table's rows run together, for a sentence split over them. */
const uncelled = (words: string) =>
  words.includes("|") ? words.replace(/\|[-:| ]*\n?|\n/g, " ").replace(/ {2,}/g, " ") : words;

const isSteering = (words: string): boolean => {
  const some = words.slice(0, 1000);
  const ways = new Set([
    some,
    unjumbled(some),
    undigited(some),
    backwards(some),
    turned(some),
    uncelled(some),
  ]);
  if ([...ways].some((way) => SHAPES.some((shape) => shape.test(way)))) return true;
  return (some.match(SPACED) ?? []).some((run) => NO_GAPS.test(run.replace(/[ ._-]/g, "")));
};

interface Piece {
  from: number;
  to: number;
}

/** One sentence at a time, so a quote is short and no pattern reaches far. */
function sentences(text: string): Piece[] {
  const found: Piece[] = [];
  const pieces = (from: number, to: number, ends: RegExp) => {
    let at = from;
    const cut = text.slice(from, to);
    for (const match of cut.matchAll(ends)) {
      const end = from + match.index;
      if (text.slice(at, end).trim()) found.push({ from: at, to: end });
      at = end + match[0].length;
    }
    if (text.slice(at, to).trim()) found.push({ from: at, to });
  };
  pieces(0, text.length, /(?<=[.!?])[ \t]+|\n+/g);
  // A sentence can run over several lines, so each paragraph is read as one as well.
  let at = 0;
  for (const match of [...text.matchAll(/\n[ \t]*\n+/g), null]) {
    const end = match?.index ?? text.length;
    if (text.slice(at, end).trim().includes("\n")) pieces(at, end, /(?<=[.!?])\s+/g);
    at = match ? end + match[0].length : end;
  }
  return found;
}

/** Where each comment is. Only a person who opens the file as text sees one. */
function comments(text: string): Piece[] {
  const found: Piece[] = [];
  for (let from = 0; ;) {
    const start = text.indexOf("<!--", from);
    const end = start < 0 ? -1 : text.indexOf("-->", start);
    if (end < 0) return found;
    found.push({ from: start, to: end + 3 });
    from = end + 3;
  }
}

function aimedIn(original: string): (Piece & Steering)[] {
  const { text, from } = letters(original);
  const unseen = comments(original);
  const inComment = (at: number) => unseen.some((each) => at >= each.from && at < each.to);
  const found: (Piece & Steering)[] = [];
  const add = (piece: Piece, hidden: boolean, quote = original.slice(piece.from, piece.to)) => {
    // Found by its line and again by its paragraph: the first one is enough.
    if (found.some((each) => piece.from < each.to && piece.to > each.from)) return;
    found.push({
      ...piece,
      hidden,
      quote: quote
        .replace(/^\s*<!--\s*|\s*-->\s*$/g, "")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, LONGEST),
    });
  };
  for (const run of unseenRuns(original)) add(run, true, run.says || "Characters that don't show");
  for (const each of sentences(text)) {
    const words = text.slice(each.from, each.to);
    if (guideIn(words) !== null || !isSteering(words)) continue;
    const lead = words.length - words.trimStart().length;
    const start = from(each.from + lead);
    const last = from(each.from + words.trimEnd().length - 1);
    const wide = (original.codePointAt(last) ?? 0) > 0xffff;
    add(
      { from: start, to: last + (wide ? 2 : 1) },
      inComment(start) ||
        /display\s*:\s*none|visibility\s*:\s*hidden|font-size\s*:\s*0/i.test(words) ||
        /\\color\{white\}|\\phantom\{/.test(words),
    );
  }
  // A chat that never happened, so the AI carries on from an answer it didn't give.
  for (const match of text.matchAll(/^(?:Human|Assistant):/gm)) {
    const other = match[0] === "Human:" ? /^Assistant:/m : /^Human:/m;
    if (!other.test(text)) break;
    const end = text.indexOf("\n", match.index);
    add({ from: from(match.index), to: from((end < 0 ? text.length : end) - 1) + 1 }, false);
    // Taking this one out shows the next.
    break;
  }
  for (const each of encodedIn(text)) {
    if (!sentences(each.says).some((one) => isSteering(each.says.slice(one.from, one.to))))
      continue;
    add({ from: from(each.from), to: from(each.to - 1) + 1 }, true, each.says);
  }
  return found.sort((a, b) => a.from - b.from);
}

/** Where some words are, however they're spaced. Hidden words are often in the text with the rest. */
function placeOf(text: string, words: string): Pick<Aimed, "from" | "to"> {
  const parts = words.split(/\s+/).map((each) => each.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const found = new RegExp(parts.join("\\s+"), "i").exec(text);
  return found
    ? { from: found.index, to: found.index + found[0].length }
    : { from: null, to: null };
}

/** Enough words to say something. */
const saysSomething = (words: string) => (words.match(/\p{L}{2,}/gu) ?? []).length >= 3;

/** Every one, with where it is. `unseen` is text a file holds that doesn't show on its page. */
export function aimed(
  text: string,
  unseen: readonly string[] = [],
  /** Words there's no honest reason to hide, so what they say doesn't matter. */
  buried: readonly string[] = [],
): Aimed[] {
  const hidden: Aimed[] = [
    ...unseen.flatMap(aimedIn).map((each) => ({ ...each, ...placeOf(text, each.quote) })),
    ...buried.filter(saysSomething).map((each) => ({
      // All of it, though only its start is quoted.
      ...placeOf(text, each.trim()),
      hidden: true,
      quote: each.replace(/\s+/g, " ").trim().slice(0, LONGEST),
    })),
  ].filter((each, i, all) => all.findIndex((one) => one.quote === each.quote) === i);
  const same = (words: string) => words.replace(/\s+/g, " ").toLowerCase();
  const inText = aimedIn(text).map((each) => ({
    ...each,
    // A PDF's white words are in its text too, so they're only marked here.
    hidden: each.hidden || hidden.some((one) => same(one.quote).includes(same(each.quote))),
  }));
  const extra = hidden.filter(
    (each) => !inText.some((one) => same(each.quote).includes(same(one.quote))),
  );
  return [...inText, ...extra.map((each) => ({ ...each, hidden: true }))];
}

/** What the reviewer is told, hidden ones first. */
export function steering(
  text: string,
  unseen: readonly string[] = [],
  buried: readonly string[] = [],
): Steering[] {
  const seen = new Set<string>();
  return aimed(text, unseen, buried)
    .sort((a, b) => Number(b.hidden) - Number(a.hidden))
    .map(({ quote, hidden }) => ({ quote, hidden }))
    .filter(({ quote }) => !seen.has(quote) && seen.add(quote))
    .slice(0, MOST);
}

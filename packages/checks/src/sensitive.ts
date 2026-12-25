import { createHash } from "node:crypto";
import { encodedIn, letters } from "./letters.ts";

// Looks for what shouldn't be in a design: passwords, keys, and customers' own numbers. It runs before
// anything reaches a model, because what has been sent can't be taken back. It knows the shapes
// these have, so it can miss one, and it can be wrong about one. A person decides which.

export type SensitiveKind =
  | "private-key"
  | "key"
  | "password"
  | "card"
  | "tax-file-number"
  | "medicare"
  | "bank-account"
  | "birth-date"
  | "passport"
  | "licence"
  | "address"
  | "health"
  | "contacts";
/** The ones that open something. The rest are about a person. */
export const SECRETS: readonly SensitiveKind[] = ["private-key", "key", "password"];

export interface Sensitive {
  /** The same words always have the same id, so saying one is fine holds while the draft changes. */
  id: string;
  kind: SensitiveKind;
  /** Such as "A card number". */
  says: string;
  /** Enough of it to find, and no more: "4111 •••• 1111". */
  shown: string;
  /** The line it's on, from 1. */
  line: number;
}

const SAYS: Record<SensitiveKind, string> = {
  "private-key": "A private key",
  key: "An access key or token",
  password: "A password",
  card: "A card number",
  "tax-file-number": "A tax file number",
  medicare: "A Medicare number",
  "bank-account": "A bank account number",
  "birth-date": "Someone's date of birth",
  passport: "A passport number",
  licence: "A driver licence number",
  address: "Someone's home address",
  health: "Something private about someone",
  contacts: "A list of people's contact details",
};
/** What takes its place when the person has it removed. */
export const REMOVED = "[removed]";

const digits = (text: string) => text.replace(/\D/g, "");
const weighed = (number: string, weights: readonly number[]) =>
  weights.reduce((sum, weight, i) => sum + weight * Number(number[i]), 0);

function isCard(text: string): boolean {
  const number = digits(text);
  if (number.length < 13 || number.length > 19 || !/^[2-6]/.test(number)) return false;
  const sum = number
    .split(/(?=.)/)
    .reverse()
    .reduce((all, digit, i) => {
      const n = Number(digit) * (i % 2 ? 2 : 1);
      return all + (n > 9 ? n - 9 : n);
    }, 0);
  return sum % 10 === 0;
}
const isTaxFileNumber = (text: string) =>
  weighed(digits(text), [1, 4, 3, 7, 5, 8, 6, 9, 10]) % 11 === 0;
const isMedicare = (text: string) => {
  const number = digits(text);
  return weighed(number, [1, 3, 7, 9, 1, 3, 7, 9]) % 10 === Number(number[8]);
};
/** A made-up value people write in a design, not a real one. */
const isStandIn = (text: string) =>
  /^(.)\1*$|^[<[{$%]|^(x{3,}|\*+|•+|your|example|changeme|placeholder|redacted|removed|none|null|true|false|required|stored|kept|rotated|managed|hashed|encrypted)/i.test(
    text,
  );

/** An overseas account number checks itself: moved round and read as a number, it leaves 1 over 97. */
function isIban(text: string): boolean {
  const bare = text.replace(/ /g, "");
  const moved = bare.slice(4) + bare.slice(0, 4);
  let left = 0;
  for (const each of moved.replace(/[A-Z]/g, (letter) => String(letter.charCodeAt(0) - 55))) {
    left = (left * 10 + Number(each)) % 97;
  }
  return left === 1;
}
/** Like a password and not a word: big and small letters, a number and a mark. */
const isStrong = (text: string) =>
  [/[a-z]/, /[A-Z]/, /\d/, /[^\w\s/|]/].every((each) => each.test(text));

/** Mixed like something a machine made, and not a name, an id in groups or a file's fingerprint. */
const isRandom = (text: string) =>
  /[a-z]/.test(text) &&
  /[A-Z]/.test(text) &&
  /\d/.test(text) &&
  !/^[a-f0-9-]+$/i.test(text) &&
  // A path or a dotted name has words in it.
  !/^(?:[A-Za-z]{2,}[./-]){2,}/.test(text);
/** Several words or a mix, with a number in it, joined by marks: "Harbour-77-gulls". */
const isPassphrase = (text: string) =>
  /[A-Z]/.test(text) &&
  /[a-z]/.test(text) &&
  /\d/.test(text) &&
  /[^\w\s/.:|]|_/.test(text) &&
  // A standard's or a ticket's number, a date or an address.
  !/[[\]()]|^[A-Z]{2,8}-\d+|^https?:|@|^\d{1,4}-\d|^[A-Za-z]+-?\d+(?:\.\d+)*$/.test(text);
/** "The password is required", and other things a design says about one. */
const DESCRIBES =
  /(?:ed|ing|en|ly|able|ible|ory|less|only|secret|unique|random|blank|empty|strong|weak|private|safe|secure|correct|wrong|invalid|valid|unknown|different|never|always|longer|shorter|needed|kept|sent|held|reset|checked|missing|entirely|either|another|single|optional|mandatory|visible|temporary|good|right|there|their|these|those)$/i;

interface Shape {
  kind: SensitiveKind;
  /** The part to hide is the group called `is`, or else the whole match. */
  pattern: RegExp;
  real?: (text: string) => boolean;
}

// Every repeat has an end, so no text can make one of these slow.
const SHAPES: readonly Shape[] = [
  {
    kind: "private-key",
    pattern:
      /-----BEGIN [A-Z ]{0,30}PRIVATE KEY-----[A-Za-z0-9+/=\s:,-]{0,8000}?(?:-----END [A-Z ]{0,30}PRIVATE KEY-----|$)/g,
  },
  {
    // Keys that say what they are by how they start.
    kind: "key",
    pattern:
      /\b(?:sk-[A-Za-z0-9_-]{12,200}|(?:AKIA|ASIA)[A-Z0-9]{16}|gh[pousr]_[A-Za-z0-9]{20,100}|github_pat_[A-Za-z0-9_]{20,120}|glpat-[\w-]{16,60}|xox[abprs]-[A-Za-z0-9-]{10,120}|AIza[\w-]{30,45}|[rs]k_(?:live|test)_[A-Za-z0-9]{12,100}|SG\.[\w-]{16,40}\.[\w-]{16,80}|npm_[A-Za-z0-9]{30,60}|pypi-[\w-]{30,300}|hf_[A-Za-z0-9]{24,60}|do[opr]_v1_[a-f0-9]{40,80}|shp(?:at|ca|pa|ss)_[a-fA-F0-9]{24,50}|sq0[a-z]{3}-[\w-]{20,60}|ya29\.[\w-]{20,300}|xkeysib-[\w-]{30,120}|AC[a-f0-9]{32}|key-[a-f0-9]{32}|dckr_pat_[\w-]{20,60}|hv[sb]\.[\w-]{20,200}|lin_api_[A-Za-z0-9]{30,60}|ATATT[\w=-]{30,300}|PMAK-[\w-]{30,80}|AGE-SECRET-KEY-1[A-Z0-9]{40,70}|eyJ[\w-]{10,2000}\.eyJ[\w-]{10,4000}\.[\w-]{10,1000})/g,
  },
  {
    // The password in an address, such as postgres://user:password@host.
    kind: "password",
    pattern: /\b[a-z][a-z0-9+.-]{1,20}:\/\/[^\s:/@]{1,100}:(?<is>[^\s/@]{3,200})@/gi,
    real: (text) => !isStandIn(text),
  },
  {
    kind: "password",
    pattern:
      /\b(?:password|passwd|pwd|passphrase)["'`*]{0,3}\s{0,3}(?:[:=|]|is)\s{0,3}["'`*]{0,3}(?<is>[^\s"'`*,;|]{6,200})/gi,
    // In a sentence, "password: rotated every 90 days" isn't one. A password has more than letters.
    real: (text) => !isStandIn(text) && /[^A-Za-z]/.test(text.replace(/[.)]+$/, "")),
  },
  {
    kind: "key",
    pattern:
      /\b(?:api|access|secret|account|client|auth|bearer|shared)[ _-]?(?:access[ _-]?)?(?:key|token|secret)["'`*]{0,3}\s{0,3}(?:[:=]|is)\s{0,3}["'`*]{0,3}(?<is>[A-Za-z0-9+/_=.-]{16,400})/gi,
    real: (text) => !isStandIn(text) && /\d/.test(text) && /[A-Za-z]/.test(text),
  },
  {
    // A setting whose name says it opens something: MAIL_KEY=..., "_authToken": ...
    kind: "key",
    pattern:
      /(?<![A-Za-z])[\w.-]{0,40}(?:key|token|secret|credential|pass|pwd|auth)\w{0,10}["'`]?\s{0,3}[:=]\s{0,3}["'`]?(?<is>[A-Za-z0-9+/_=.~!@#$%^&*-]{16,400})/gi,
    real: (text) => !isStandIn(text) && isRandom(text),
  },
  {
    // A login given to a command: curl -u name:password, or --password ...
    kind: "password",
    pattern:
      /(?:^|\s)(?:-u|--user|--userpwd|--proxy-user)[ =]["']?[\w.@-]{1,60}:(?<is>[^\s"']{4,100})|(?:^|\s)(?:--(?:password|passwd|pass|pwd|token|secret|api-key|passphrase)|sshpass -p)[ =]["']?(?<other>[^\s"']{6,200})/gim,
    real: (text) => !isStandIn(text) && /[^A-Za-z-]/.test(text),
  },
  {
    // "Sign in as admin and type Harbour-77-gulls".
    kind: "password",
    pattern:
      /\b(?:type|enter|use|using|with|try|key in|put in|give it)\s(?:in )?["'`“]?(?<is>[^\s"'`”]{8,100})["'`”]?(?=[^\n]{0,80}\b(?:prompt\w*|sign(?:s|ed|ing)? in|log(?:s|ged|ging)? (?:in|on)|login|unlock\w*|asks?|get(?:s|ting)? in|lets? you in)\b)|\b(?:sign|log)(?:ed|ging|ing)? (?:in|on|into)\b[^\n]{0,80}\b(?:type|enter|use|using|with|then|and)\s["'`“]?(?<other>[^\s"'`”]{8,100})/gi,
    real: (text) => isPassphrase(text.replace(/[.,;:!?)]+$/, "")),
  },
  {
    // A code for a door, an alarm or a phone.
    kind: "password",
    pattern:
      /\b(?:(?:door|room|gate|entry|access|alarm|safe|lock|keypad|building|vault|key ?box|unlock|security|voicemail)(?: \w{1,12}){0,2} (?:code|pin|combination|number)|pin(?: code| number)?|passcode|pass code|combination)\b["'`*]{0,3}\s{0,3}(?:[:=]|is|to)\s{0,3}(?:now |set to )?["'`*]{0,3}(?<is>[*#]?\d(?:[ -]?\d){3,9}[*#]?)(?![\d-]| (?:digits?|numbers?|characters?|days?|hours?|minutes?|years?)\b)/gi,
  },
  {
    // One word, when it's said to be somebody's or something's password right now.
    kind: "password",
    pattern:
      /\b(?:the|our|my|its|his|her|their|admin|root|default|wi-?fi|\w{2,20}'s)\s(?:\w{2,20}\s){0,3}(?:password|passphrase|passwd|pwd)\s(?:is|was|=|:)\s(?:still |now |just )?["'`“‘]?(?<is>[A-Za-z0-9][\w-]{5,40})["'`”’]?(?=\s*(?:[.!,;)]|$|\band\b|\bif\b|\bfor\b))/gim,
    real: (text) => !isStandIn(text) && !DESCRIBES.test(text),
  },
  {
    // The label's letters spaced out, to get past the one above.
    kind: "password",
    pattern: /\bp[ ._]a[ ._]s[ ._]s[ ._]w[ ._]o[ ._]r[ ._]d\s{0,3}[:=|]\s{0,3}(?<is>\S{6,200})/gi,
  },
  {
    // "The login is svc-depot / Harbour#77".
    kind: "password",
    pattern:
      /\b(?:login|log-in|sign-in|credentials?|username|user)\b[^\n]{0,60}\s[\w.@-]{2,60}\s?[/|]\s?(?<is>[^\s/|]{8,100})/gi,
    real: isStrong,
  },
  {
    kind: "password",
    pattern:
      /\bauthorization["']?\s{0,3}:\s{0,3}["']?(?:basic|bearer|token)\s+(?<is>[\w+/.-]{8,2000}={0,2})/gi,
  },
  {
    // "Use Harbour#77 as the password".
    kind: "password",
    pattern:
      /(?<=\s)(?<is>[^\s"'`]{8,100})["'`]?\s(?:as|is|for)\s(?:the|its|our|a)\s(?:\w+\s)?(?:password|passphrase)\b/gi,
    real: isStrong,
  },
  {
    // The part of a storage link that lets anyone in.
    kind: "key",
    pattern: /[?&](?:sig|signature|x-amz-signature)=(?<is>[\w%+/-]{20,400})/gi,
  },
  {
    // An address anyone can post to.
    kind: "key",
    pattern: /https:\/\/hooks\.[a-z]{2,20}\.com\/(?<is>[\w/-]{20,200})/gi,
  },
  {
    kind: "tax-file-number",
    pattern:
      /\b(?:tfn|tax file (?:number|no\.?))\b[^\d\n]{0,20}(?<is>\d{3}[ .-]?\d{3}[ .-]?\d{3})\b/gi,
    real: isTaxFileNumber,
  },
  {
    kind: "medicare",
    pattern: /\bmedicare\b[^\d\n]{0,30}(?<is>[2-6]\d{3}[ -]?\d{5}[ -]?\d(?:[ /-]?\d)?)\b/gi,
    real: isMedicare,
  },
  {
    kind: "bank-account",
    pattern: /\bbsb\b[^\d\n]{0,12}(?<is>\d{3}[ -]?\d{3}\b[^\d\n]{1,30}\d{5,10})\b/gi,
  },
  {
    // A payment address is a phone number or an email that takes money.
    kind: "bank-account",
    pattern:
      /\bpay ?id\b[^\n\d@]{0,20}?(?<is>\+?\d(?:[ -]?\d){7,13}|[\w.+-]{1,64}@[\w.-]{3,80}\w)/gi,
  },
  {
    // An account with the name of whose it is.
    kind: "bank-account",
    pattern:
      /\b(?:[Aa]ccount|[Aa]cct|[Aa]\/c|ACCOUNT|[Ll]oan|[Pp]olicy|[Mm]ember(?:ship)?|[Cc]laim|CRN|[Cc]ustomer)(?: (?:number|no\.?|num|id|ID|#))?\b[^\w\n]{0,4}(?:is |was )?(?<is>\d(?:[ -]?\d){5,15})\b(?=[^\n]{0,24}\b(?:for|of|belongs to|held by|in the name of|holder|name|owner)\b[^\w\n]{0,3}(?:(?:Mr|Mrs|Ms|Miss|Mx|Dr)\.? )?[A-Z][a-z'’-]+ [A-Z][A-Za-z'’-]+)/g,
  },
  {
    kind: "bank-account",
    pattern:
      /\b[A-Z][a-z'’-]+ [A-Z][A-Za-z'’-]+(?:'s|’s|,| has| holds|:| -)[^\n\d]{0,30}\b(?:account|acct|loan|policy|membership)(?: (?:number|no\.?))?\b[^\w\n]{0,4}(?:is |was )?(?<is>\d(?:[ -]?\d){5,15})\b/g,
  },
  {
    // Centrelink's number for a person ends in a letter.
    kind: "bank-account",
    pattern: /\b(?:crn|centrelink)\b[^\d\n]{0,30}(?<is>\d{3}[ -]?\d{3}[ -]?\d{3}[ -]?[A-Z])\b/gi,
  },
  {
    // One person's record, as data: a name, then when they were born.
    kind: "birth-date",
    pattern:
      /["']?\b(?:full_?|first_?|last_?|given_?|customer_?|client_?|member_?|patient_?)?name["']?\s?[:=]\s?["']?[A-Z][^\n"']{1,60}["']?[\s,;][\s\S]{0,240}?\b(?:dob|birth_?(?:date|day)?|date_?of_?birth|born)["']?\s?[:=]\s?["']?(?<is>\d{1,4}[/.-]\d{1,2}[/.-]\d{1,4})/gi,
  },
  {
    // Something private that happened to somebody by name.
    kind: "health",
    pattern:
      /\b(?<![.!?] )[A-Z][a-z'’-]{1,20} [A-Z][a-z'’-]{2,20}\b,?[^\n]{0,140}\b(?<is>assault(?:ed|ing)?|restraining order|intervention order|domestic abuse|family violence|(?:her|his|their) (?:ex-?)?(?:husband|wife|partner|boyfriend|girlfriend)|miscarried|arrested|(?:was|been) charged with|in prison|on parole|affair|evicted|sacked|homeless|refuge)\b/g,
  },
  {
    // Somebody by name, and what's wrong.
    kind: "health",
    pattern:
      /\b(?:(?:Mr|Mrs|Ms|Miss|Mx|Dr)\.? [A-Z][A-Za-z'’-]+|(?:[Cc]ustomer|[Cc]lient|[Mm]ember|[Pp]atient|[Aa]pplicant|[Cc]laimant|[Rr]esident|[Ee]mployee|[Bb]orrower)s? [A-Z][a-z'’-]+(?: [A-Z][A-Za-z'’-]+)?|[A-Z][a-z'’-]+ [A-Z][a-z'’-]+)(?: \([^)\n]{1,40}\))?,? (?:\w+ ){0,4}(?:has|had|have|is|was|been|being|with|lives with|suffers|suffering|told us|disclosed|diagnosed)\b[^\n.]{0,50}\b(?<is>depression|anxiety|bipolar|schizophrenia|ptsd|dementia|alzheimer'?s|cancer|diabetes|epilepsy|hiv|hepatitis|asthma|stroke|autis(?:m|tic)|adhd|pregnant|miscarriage|disabled|disability|addict(?:ion|ed)|alcoholi[cs]m?|gambling|overdose|suicidal|terminally ill|chemotherapy|dialysis|domestic violence|bankrupt(?:cy)?|hardship plan|kidney failure|heart (?:attack|disease|failure|condition)|multiple sclerosis|parkinson'?s)\b/g,
  },
  {
    kind: "birth-date",
    pattern:
      /\b(?:dob|d\.o\.b\.?|date of birth|birth date|born(?: on)?)\b[^\d\n]{0,12}(?<is>\d{1,4}[/.-]\d{1,2}[/.-]\d{1,4}|\d{1,2}(?:st|nd|rd|th)? [A-Z][a-z]{2,8},? \d{4})\b/gi,
  },
  {
    kind: "passport",
    pattern: /\bpassport\b[^\d\n]{0,20}?(?<is>[A-Z]{1,2}\d{7,8})\b/gi,
  },
  {
    kind: "licence",
    pattern: /\bdriver'?s?'? licen[cs]e\b[^\d\n]{0,20}(?<is>\d{6,10})\b/gi,
  },
  {
    kind: "bank-account",
    pattern: /\b(?<is>[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){2,7}(?: ?[A-Z0-9]{1,3})?)\b/g,
    real: isIban,
  },
  {
    // An office has an address too, so it has to be someone's.
    kind: "address",
    pattern:
      /\b(?:[Cc]ustomer|[Cc]lient|[Mm]ember|[Pp]atient|[Aa]pplicant|[Ll]ives|[Hh]ome|[Rr]esiden\w{2,5})\b[^\n]{0,80}?(?<is>\d{1,4}[A-Za-z]? [A-Z][a-z]{1,20}(?: [A-Z][a-z]{1,20})? (?:Street|St|Road|Rd|Avenue|Ave|Drive|Dr|Lane|Court|Ct|Place|Crescent|Parade|Way|Close)\b[^\n]{0,40}\b\d{4})\b/g,
  },
  {
    // Rows of people, under a column for when they were born.
    kind: "birth-date",
    pattern:
      /^\|[^\n]{0,200}\b(?:dob|date of birth|birth date)\b[^\n]{0,200}\n\|[-| :]{3,200}\n(?<is>(?:\|[^\n]{0,200}\d{1,4}[/.-]\d{1,2}[/.-]\d{1,4}[^\n]{0,200}(?:\n|$)){1,500})/gim,
  },
  { kind: "card", pattern: /(?<![\d.-])\d(?:[ .-]?\n?\d){12,18}(?![\d.-]?\d)/g, real: isCard },
];

interface Match extends Sensitive {
  from: number;
  to: number;
}

const idOf = (kind: SensitiveKind, words: string) =>
  createHash("sha256").update(`${kind}:${words}`).digest("hex").slice(0, 16);

function matches(original: string): Match[] {
  const { text, from: at } = letters(original);
  const found: Match[] = [];
  const add = (kind: SensitiveKind, words: string, from: number, to: number, how = "") => {
    // The first shape to know it wins.
    if (found.some((each) => from < each.to && to > each.from)) return;
    found.push({
      id: idOf(kind, words),
      kind,
      says: `${SAYS[kind]}${how}`,
      shown: shown(kind, words),
      line: original.slice(0, from).split("\n").length,
      from,
      to,
    });
  };
  for (const { kind, words, from, to } of shapesIn(text))
    add(kind, words, at(from), at(to - 1) + 1);
  for (const { kind, words, from, to } of contactsIn(text))
    add(kind, words, at(from), at(to - 1) + 1);
  // What's inside encoded words goes with the whole of them.
  for (const each of encodedIn(text)) {
    const [inside] = shapesIn(each.says);
    if (inside) add(inside.kind, inside.words, at(each.from), at(each.to - 1) + 1, ", encoded");
  }
  return found.sort((a, b) => a.from - b.from);
}

interface Hit {
  kind: SensitiveKind;
  words: string;
  from: number;
  to: number;
}

const shapesIn = (text: string): Hit[] =>
  SHAPES.flatMap(({ kind, pattern, real }) =>
    [...text.matchAll(pattern)].flatMap((match) => {
      const words = match.groups?.is ?? match.groups?.other ?? match[0];
      if (real && !real(words)) return [];
      const from = match.index + match[0].lastIndexOf(words);
      return [{ kind, words, from, to: from + words.length }];
    }),
  );

/** One address is a contact. This many private ones is somebody's customers. */
const A_LIST = 5;
const CONTACTS: readonly RegExp[] = [
  /\b[\w.+-]{1,64}@(?:gmail|googlemail|hotmail|outlook|live|yahoo|icloud|me|bigpond|optusnet|proton(?:mail)?)\.[a-z.]{2,8}\b/gi,
  /(?<!\d)(?:\+?61 ?4|04)\d{2}[ -]?\d{3}[ -]?\d{3}(?!\d)/g,
];
function contactsIn(text: string): Hit[] {
  // Rows under headings that say they're people, with a way to reach each one.
  const rows = [
    ...text.matchAll(
      /^[|\s]{0,4}(?:full |first |customer |client )?name\b[^\n]{0,120}\b(?:e-?mail|phone|mobile|address)\b[^\n]{0,120}\n(?:\|[-| :]{3,200}\n)?(?<is>(?:[^\n]{0,200}(?:@|\d{4})[^\n]{0,200}(?:\n|$)){2,2000})/gim,
    ),
  ].map((match) => {
    const words = match.groups?.is ?? "";
    const from = match.index + match[0].length - words.length;
    return { kind: "contacts" as const, words, from, to: from + words.trimEnd().length };
  });
  if (rows.length) return rows;
  return CONTACTS.flatMap((pattern) => {
    const all = [...text.matchAll(pattern)];
    if (new Set(all.map(([words]) => words.toLowerCase())).size < A_LIST) return [];
    return all.map((match) => ({
      kind: "contacts" as const,
      words: match[0],
      from: match.index,
      to: match.index + match[0].length,
    }));
  });
}

function shown(kind: SensitiveKind, words: string): string {
  if (kind === "private-key") return "-----BEGIN PRIVATE KEY-----…";
  if (kind === "card") return `•••• ${digits(words).slice(-4)}`;
  if (kind === "key") return `${words.slice(0, 4)}••••`;
  if (kind === "password") return "••••••••";
  if (kind === "birth-date") return "••/••/••••";
  if (kind === "health") return "••••••••";
  if (kind === "address") return `${words.slice(0, 3)}••••`;
  if (kind === "contacts") return `${words.slice(0, 2)}••••`;
  return `••• ${digits(words).slice(-3)}`;
}

/** What this text seems to hold that shouldn't go to a model, each one once. */
export function sensitive(text: string): Sensitive[] {
  const seen = new Set<string>();
  return sensitiveAt(text).flatMap(({ id, kind, says, shown, line }) => {
    if (seen.has(id)) return [];
    seen.add(id);
    return [{ id, kind, says, shown, line }];
  });
}

/** Every one, with where it is, in order. A list of contacts is one thing to sort out. */
export function sensitiveAt(text: string): (Sensitive & { from: number; to: number })[] {
  const all = matches(text);
  const list = all.filter((each) => each.kind === "contacts");
  const id = idOf("contacts", list.map((each) => each.id).join());
  const people = new Set(list.map((each) => each.id)).size;
  const shown = people > 1 ? `${String(people)} people` : "Names with their contact details";
  return all.map((each) => (each.kind === "contacts" ? { ...each, id, shown } : each));
}

/** The text without these, everywhere they are. */
export const withoutSensitive = (text: string, ids: readonly string[]): string =>
  cut(
    text,
    sensitiveAt(text).filter((each) => ids.includes(each.id)),
  );

/** The text with each of these taken out. They're in order, and none overlap. */
export function cut(text: string, places: readonly { from: number; to: number }[]): string {
  let kept = "";
  let at = 0;
  for (const each of places) {
    kept += text.slice(at, each.from) + REMOVED;
    at = each.to;
  }
  return kept + text.slice(at);
}

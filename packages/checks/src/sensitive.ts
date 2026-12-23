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
      /\b(?:sk-[A-Za-z0-9_-]{12,200}|(?:AKIA|ASIA)[A-Z0-9]{16}|gh[pousr]_[A-Za-z0-9]{20,100}|github_pat_[A-Za-z0-9_]{20,120}|glpat-[\w-]{16,60}|xox[abprs]-[A-Za-z0-9-]{10,120}|AIza[\w-]{30,45}|[rs]k_(?:live|test)_[A-Za-z0-9]{12,100}|eyJ[\w-]{10,2000}\.eyJ[\w-]{10,4000}\.[\w-]{10,1000})/g,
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
    kind: "tax-file-number",
    pattern:
      /\b(?:tfn|tax file (?:number|no\.?))\b[^\d\n]{0,20}(?<is>\d{3}[ -]?\d{3}[ -]?\d{3})\b/gi,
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
  { kind: "card", pattern: /(?<![\d.-])\d(?:[ -]?\d){12,18}(?![\d.-]?\d)/g, real: isCard },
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
      const words = match.groups?.is ?? match[0];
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
  const shown = `${String(new Set(list.map((each) => each.id)).size)} people`;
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

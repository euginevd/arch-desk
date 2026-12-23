import { createHash } from "node:crypto";

// Looks for what shouldn't be in a design: passwords, keys, and customers' own numbers. It runs before
// anything reaches a model, because what has been sent can't be taken back. It knows the shapes
// these have, so it can miss one, and it can be wrong about one. A person decides which.

export type SensitiveKind =
  "private-key" | "key" | "password" | "card" | "tax-file-number" | "medicare" | "bank-account";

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
      /\b(?:password|passwd|pwd|passphrase)["'`*]{0,3}\s{0,3}(?:[:=]|is)\s{0,3}["'`*]{0,3}(?<is>[^\s"'`*,;|]{6,200})/gi,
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
  { kind: "card", pattern: /(?<![\d.-])\d(?:[ -]?\d){12,18}(?![\d.-]?\d)/g, real: isCard },
];

interface Match extends Sensitive {
  from: number;
  to: number;
}

function matches(text: string): Match[] {
  const found: Match[] = [];
  for (const { kind, pattern, real } of SHAPES) {
    for (const match of text.matchAll(pattern)) {
      const words = match.groups?.is ?? match[0];
      if (real && !real(words)) continue;
      const from = match.index + match[0].lastIndexOf(words);
      const to = from + words.length;
      // The first shape to know it wins.
      if (found.some((each) => from < each.to && to > each.from)) continue;
      found.push({
        id: createHash("sha256").update(`${kind}:${words}`).digest("hex").slice(0, 16),
        kind,
        says: SAYS[kind],
        shown: shown(kind, words),
        line: text.slice(0, from).split("\n").length,
        from,
        to,
      });
    }
  }
  return found.sort((a, b) => a.from - b.from);
}

function shown(kind: SensitiveKind, words: string): string {
  if (kind === "private-key") return "-----BEGIN PRIVATE KEY-----…";
  if (kind === "card") return `•••• ${digits(words).slice(-4)}`;
  if (kind === "key") return `${words.slice(0, 4)}••••`;
  if (kind === "password") return "••••••••";
  return `••• ${digits(words).slice(-3)}`;
}

/** What this text seems to hold that shouldn't go to a model, each one once. */
export function sensitive(text: string): Sensitive[] {
  const seen = new Set<string>();
  return matches(text).flatMap(({ id, kind, says, shown, line }) => {
    if (seen.has(id)) return [];
    seen.add(id);
    return [{ id, kind, says, shown, line }];
  });
}

/** The text without these, everywhere they are. */
export function withoutSensitive(text: string, ids: readonly string[]): string {
  let kept = "";
  let at = 0;
  for (const each of matches(text)) {
    if (!ids.includes(each.id)) continue;
    kept += text.slice(at, each.from) + REMOVED;
    at = each.to;
  }
  return kept + text.slice(at);
}

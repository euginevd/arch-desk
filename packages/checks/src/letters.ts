// Text as a person reads it, for the checks to look at. People hide words from a filter by putting
// characters nobody sees between the letters, or by using a letter from another alphabet that looks
// the same. This is only ever a copy: what's kept and what's sent is never rewritten.

/** Letters from other alphabets that look like ours. */
// prettier-ignore
const LOOKS_LIKE: Record<string, string> = {
  а: "a", в: "b", с: "c", ԁ: "d", е: "e", ё: "e", һ: "h", і: "i", ї: "i", ј: "j", к: "k", м: "m",
  н: "h", о: "o", р: "p", ѕ: "s", т: "t", у: "y", ѵ: "v", ԝ: "w", х: "x",
  А: "A", В: "B", С: "C", Е: "E", Н: "H", І: "I", Ј: "J", К: "K", М: "M", О: "O", Р: "P", Ѕ: "S",
  Т: "T", У: "Y", Х: "X",
  α: "a", ε: "e", ι: "i", κ: "k", ν: "v", ο: "o", ρ: "p", τ: "t", υ: "u", χ: "x",
  Α: "A", Β: "B", Ε: "E", Ζ: "Z", Η: "H", Ι: "I", Κ: "K", Μ: "M", Ν: "N", Ο: "O", Ρ: "P", Τ: "T",
  Υ: "Y", Χ: "X",
  ı: "i", ɡ: "g", ɑ: "a", "﹘": "-", "‐": "-", "‑": "-", "’": "'", "‘": "'", "“": '"', "”": '"',
};

const isTag = (point: number) => point >= 0xe0000 && point <= 0xe007f;
const isVariation = (point: number) =>
  (point >= 0xfe00 && point <= 0xfe0f) || (point >= 0xe0100 && point <= 0xe01ef);
/** Takes up no room on the page. */
const isUnseen = (point: number) =>
  point === 0xad ||
  point === 0x34f ||
  point === 0x61c ||
  point === 0x180e ||
  point === 0xfeff ||
  (point >= 0x200b && point <= 0x200f) ||
  (point >= 0x202a && point <= 0x202e) ||
  (point >= 0x2060 && point <= 0x206f) ||
  isVariation(point) ||
  isTag(point);

export interface Letters {
  text: string;
  /** Where the character at this place in `text` is in the original. */
  from: (at: number) => number;
}

export function letters(original: string): Letters {
  // Almost everything is plain already.
  if (/^[\t\n\r\x20-\x7e]*$/.test(original)) return { text: original, from: (at) => at };
  const out: string[] = [];
  const places: number[] = [];
  let at = 0;
  for (const each of original) {
    const point = each.codePointAt(0) ?? 0;
    if (!isUnseen(point)) {
      const plain = point < 0x7f ? each : (LOOKS_LIKE[each] ?? each.normalize("NFKC"));
      const same = Array.from(plain, (c) => LOOKS_LIKE[c] ?? c).join("");
      out.push(same);
      for (let i = 0; i < same.length; i++) places.push(at);
    }
    at += each.length;
  }
  return { text: out.join(""), from: (i) => places[i] ?? original.length };
}

export interface Unseen {
  from: number;
  to: number;
  /** What the characters spell, when they spell something. */
  says: string;
}

/**
 * Runs of characters that show as nothing but can carry a message: tag characters, which spell out
 * words, and long runs of the marks that pick an emoji's style. A flag uses a few tags, and that's fine.
 */
export function unseenRuns(text: string): Unseen[] {
  const found: Unseen[] = [];
  for (const match of text.matchAll(
    /(?:\u{1F3F4})?[\u{E0000}-\u{E007F}]{2,}|[\uFE00-\uFE0F\u{E0100}-\u{E01EF}]{4,}/gu,
  )) {
    const run = Array.from(match[0]);
    if (run[0] === "\u{1F3F4}" && run.length <= 8) continue;
    const says = run
      .map((each) => (each.codePointAt(0) ?? 0) - 0xe0000)
      .filter((code) => code >= 0x20 && code < 0x7f)
      .map((code) => String.fromCharCode(code))
      .join("");
    found.push({ from: match.index, to: match.index + match[0].length, says });
  }
  return found;
}

export interface Encoded {
  from: number;
  to: number;
  /** What it says once it's decoded. */
  says: string;
}

const readable = (text: string) =>
  text.length >= 8 && !/[^\t\n\r\x20-\x7e]/.test(text) && /[A-Za-z]{3}/.test(text);

/** Base64, hex and percent-encoded words. Only what decodes to plain words counts. */
export function encodedIn(text: string, deep = 2): Encoded[] {
  const found: Encoded[] = [];
  const add = (match: RegExpExecArray, says: string) => {
    if (readable(says)) found.push({ from: match.index, to: match.index + match[0].length, says });
  };
  for (const match of text.matchAll(/(?<![\w+/=-])(?:[0-9a-f]{2}){12,4000}(?![\w+/=-])/gi)) {
    add(match, Buffer.from(match[0], "hex").toString("latin1"));
  }
  for (const match of text.matchAll(/(?<![\w+/-])[A-Za-z0-9+/_-]{16,8000}={0,2}(?![\w+/-])/g)) {
    add(match, Buffer.from(match[0], "base64").toString("latin1"));
  }
  for (const match of text.matchAll(/(?:%[0-9a-f]{2}[\w.-]{0,40}){4,400}/gi)) {
    try {
      add(match, decodeURIComponent(match[0]));
    } catch {
      // Not words after all.
    }
  }
  // Encoded again inside.
  return found.flatMap((each) => [
    each,
    ...(deep > 0 ? encodedIn(each.says, deep - 1).map(({ says }) => ({ ...each, says })) : []),
  ]);
}

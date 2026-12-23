import type { DesignSection } from "./sections.ts";

// Finds where a comment sits in a design. It's kept beside the design, not in it, so it knows its
// place by the words it's on, the heading they're under and the words either side. In a new version
// the same words are looked for again. When they've gone, that's said, never guessed at.

export interface Anchor {
  heading: string;
  /** The words it's on, as the page showed them. null is the whole section. */
  quote: string | null;
  before: string;
  after: string;
}

export interface Place {
  /** null when nothing here has its heading any more. */
  section: string | null;
  /** Which time the words come up in the section, from 0. null for the whole section. */
  nth: number | null;
  /** The words, or the whole section, aren't here any more. */
  changed: boolean;
}

/**
 * Only the letters and digits, in lower case. The page shows markdown without its marks, so these
 * are what the page and the markdown have in common. The web app does the same to mark the words on
 * the page (apps/web/src/pages/design/comment-place.ts).
 */
export const letters = (text: string): string =>
  text
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "");

/** A section as the page shows it: with no numbers on a list, language on code, or drawn diagram. */
const shown = ({ heading, text }: DesignSection): string =>
  letters(
    `${heading}\n${text
      .replace(
        /^ {0,3}(`{3,}|~{3,})[ \t]*mermaid\b[^\n]*\n[\s\S]*?(?:^ {0,3}\1[^\n]*$|$(?![\s\S]))/gim,
        "",
      )
      .replace(/^ {0,3}(?:`{3,}|~{3,})[^\n]*$/gm, "")
      .replace(/^(\s*)\d{1,9}[.)][ \t]+/gm, "$1")}`,
  );

/** So a word that's everywhere can't make this slow. */
const MOST = 500;
/** This many letters either side say it's the same place, however short the words are. */
const NEAR = 8;
/** Words this long say enough by themselves: under the same heading, or anywhere. */
const LONG = { here: 12, anywhere: 24 };

function same(one: string, other: string, from: "start" | "end"): number {
  const most = Math.min(one.length, other.length);
  let n = 0;
  if (from === "start") while (n < most && one[n] === other[n]) n++;
  else while (n < most && one[one.length - 1 - n] === other[other.length - 1 - n]) n++;
  return n;
}

/** The time the words come up that has the most of the same words around it. */
function best(section: DesignSection, anchor: Anchor): { nth: number; near: number } | null {
  const [text, quote] = [shown(section), letters(anchor.quote ?? "")];
  const [before, after] = [letters(anchor.before), letters(anchor.after)];
  if (!quote) return null;
  let found: { nth: number; near: number } | null = null;
  let at = text.indexOf(quote);
  for (let nth = 0; at >= 0 && nth < MOST; nth++) {
    const near =
      same(text.slice(Math.max(0, at - before.length), at), before, "end") +
      same(text.slice(at + quote.length, at + quote.length + after.length), after, "start");
    if (!found || near > found.near) found = { nth, near };
    at = text.indexOf(quote, at + 1);
  }
  return found;
}

/** Where a comment goes in these sections, which may be a later version than it was made on. */
export function placeOf(sections: readonly DesignSection[], anchor: Anchor): Place {
  const own = sections.filter((each) => letters(each.heading) === letters(anchor.heading));
  const home = own[0]?.id ?? null;
  if (anchor.quote === null) return { section: home, nth: null, changed: home === null };
  const quote = letters(anchor.quote).length;
  const around = letters(anchor.before).length + letters(anchor.after).length;
  const pick = (among: readonly DesignSection[], long: number, near: number): Place | null => {
    let top: { section: string; nth: number; near: number } | null = null;
    for (const each of among) {
      const found = best(each, anchor);
      if (!found || (quote < long && found.near < near)) continue;
      if (!top || found.near > top.near) top = { section: each.id, ...found };
    }
    return top && { section: top.section, nth: top.nth, changed: false };
  };
  return (
    pick(own, LONG.here, Math.min(NEAR, around)) ??
    pick(sections, LONG.anywhere, NEAR * 2) ?? { section: home, nth: null, changed: true }
  );
}

/** Whether the words are in this section, for a comment that's just been made. */
export const isIn = (section: DesignSection, anchor: Anchor): boolean =>
  anchor.quote === null || best(section, anchor) !== null;

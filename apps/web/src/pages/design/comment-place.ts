// Turns words someone selected on the page into what a comment is kept by, and finds the words again
// to mark them. Nothing is added to the page itself: the browser paints the marks (comments.css).

/** The words of a section, with where each character came from. */
interface Reading {
  text: string;
  from: { node: Text; offset: number }[];
}

/** What the page adds that isn't in the design's own words, and a diagram, which is a picture. */
const NOT_WORDS = "svg, figcaption, [data-diagram], button";
const BLOCK = "p, li, td, th, h3, h4, pre, blockquote";
const AROUND = 80;
export const MOST_QUOTED = 1000;

function read(element: Element): Reading {
  const words = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  const reading: Reading = { text: "", from: [] };
  let block: Element | null = null;
  for (let node = words.nextNode() as Text | null; node; node = words.nextNode() as Text | null) {
    const parent = node.parentElement;
    if (!parent || parent.closest(NOT_WORDS)) continue;
    const own = parent.closest(BLOCK);
    // Two cells or two paragraphs aren't one word.
    if (block && own !== block) {
      reading.text += " ";
      reading.from.push({ node, offset: 0 });
    }
    block = own;
    for (let offset = 0; offset < node.length; offset++) reading.from.push({ node, offset });
    reading.text += node.data;
  }
  return reading;
}

/** Only letters and digits, as packages/checks/src/place.ts does it, and where each one was. */
export function lettersOf(text: string): { letters: string; at: number[] } {
  let letters = "";
  const at: number[] = [];
  let offset = 0;
  for (const each of text) {
    const plain = each
      .normalize("NFKD")
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, "");
    for (let i = 0; i < plain.length; i++) at.push(offset);
    letters += plain;
    offset += each.length;
  }
  return { letters, at };
}

export interface Picked {
  quote: string;
  before: string;
  after: string;
}

/** The part of a selection that's in this section, or null when it has no words. */
export function pickedIn(element: Element, range: Range): Picked | null {
  const { text, from } = read(element);
  let [first, last] = [-1, -1];
  let node: Text | null = null;
  let [start, end] = [0, 0];
  for (const [i, each] of from.entries()) {
    if (each.node !== node) {
      node = each.node;
      const inside = range.intersectsNode(node);
      start = !inside ? node.length : node === range.startContainer ? range.startOffset : 0;
      end = !inside ? 0 : node === range.endContainer ? range.endOffset : node.length;
    }
    if (each.offset < start || each.offset >= end) continue;
    if (first < 0) first = i;
    last = i;
  }
  if (first < 0) return null;
  // A drag that starts or stops inside a word means the whole word.
  const isLetter = (at: number) => /[\p{L}\p{N}]/u.test(text.charAt(at));
  while (isLetter(first) && isLetter(first - 1)) first--;
  while (isLetter(last) && isLetter(last + 1)) last++;
  const quote = text
    .slice(first, last + 1)
    .trim()
    .slice(0, MOST_QUOTED)
    .trim();
  if (!lettersOf(quote).letters) return null;
  const until = text.indexOf(quote, first) + quote.length;
  return {
    quote,
    before: text.slice(Math.max(0, first - AROUND), first),
    after: text.slice(until, until + AROUND),
  };
}

/** Where these words are in the section, the nth time they come up. */
export function rangeOf(element: Element, quote: string, nth: number): Range | null {
  const { text, from } = read(element);
  const { letters, at } = lettersOf(text);
  const words = lettersOf(quote).letters;
  if (!words) return null;
  let found = letters.indexOf(words);
  for (let n = 0; n < nth && found >= 0; n++) found = letters.indexOf(words, found + 1);
  if (found < 0) return null;
  const start = from[at[found] ?? 0];
  const end = from[at[found + words.length - 1] ?? 0];
  if (!start || !end) return null;
  const range = document.createRange();
  range.setStart(start.node, start.offset);
  range.setEnd(end.node, end.offset + 1);
  return range;
}

/** Older browsers can't paint these. The comment still shows beside its section, with its words. */
const canPaint = () => typeof CSS !== "undefined" && "highlights" in CSS;

export function paint(name: string, ranges: readonly Range[]): void {
  if (!canPaint()) return;
  if (ranges.length) CSS.highlights.set(name, new Highlight(...ranges));
  else CSS.highlights.delete(name);
}

/** Whether a click landed on these words. */
export function isOn(range: Range, x: number, y: number): boolean {
  return [...range.getClientRects()].some(
    (box) => x >= box.left && x <= box.right && y >= box.top && y <= box.bottom,
  );
}

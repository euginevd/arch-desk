// Just enough of Mermaid's flowcharts to draw one: boxes, arrows and the words on them. Anything it
// doesn't know makes it answer null, and the page shows the code as it is.

export interface Box {
  id: string;
  label: string;
  /** A store, such as a database. */
  round: boolean;
  /** The part it's drawn inside, such as "The bank's own cloud", or empty. */
  zone: string;
  x: number;
  y: number;
}
export interface Arrow {
  from: Box;
  to: Box;
  label: string;
  dotted: boolean;
  /**
   * Set for one that goes round the boxes and under them, each on a line of its own: it leads back, or
   * another box is in its way. Behind that box, it would look like that box's own.
   */
  lane: number | null;
}
export interface Flowchart {
  boxes: Box[];
  arrows: Arrow[];
  width: number;
  height: number;
}

export const BOX = { width: 138, height: 50 } as const;
const GAP = { across: 104, down: 30 } as const;
const MOST = 30;
/** Room under the boxes and beside them for arrows that go round, and between two of those. */
const UNDER = 18;
const SIDE = 14;
const LANE = 18;

const NODE =
  /^\s*([\w-]{1,60})(?:\s*(\[\(|\[\[|\(\[|\(\(|\{\{|\[|\(|\{)\s*(?:"([^"]{1,120})"|([^"\]})]{1,120}))\s*(\)\]|\]\]|\]\)|\)\)|\}\}|\]|\)|\}))?/;
const ARROW =
  /^\s*(?:(<?-->|<?==>|<?-\.->|---)(?:\|\s*"?([^|"]{0,80})"?\s*\|)?|--\s+"?([^-"]{1,80}?)"?\s+-->|-\.\s+"?([^."]{1,80}?)"?\s+\.->)/;

/** subgraph Name, subgraph id [Name] or subgraph id ["Name"]. */
const ZONE = /^subgraph\b\s*"?([^"[\]]{0,120}?)"?\s*(?:\[\s*"?([^"[\]]{1,120})"?\s*\])?$/i;

export function flowchart(code: string): Flowchart | null {
  const lines = code
    .split(/\r?\n|;/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("%%"));
  const [, down] = /^(?:flowchart|graph)\s+(?:LR|RL|(TD|TB|BT))\b/i.exec(lines.shift() ?? "") ?? [
    null,
  ];
  if (down === null) return null;
  const boxes = new Map<string, Box>();
  const zones: string[] = [];
  const arrows: Arrow[] = [];
  const box = (rest: string): [Box, string] | null => {
    const found = NODE.exec(rest);
    const id = found?.[1];
    if (!found || !id) return null;
    const own = boxes.get(id) ?? { id, label: id, round: false, zone: "", x: 0, y: 0 };
    own.zone ||= zones.at(-1) ?? "";
    // In quotes, a name can have brackets of its own.
    const name = found[3] ?? found[4];
    if (name) {
      own.label = name.replace(/<br\s*\/?>/gi, " ").trim();
      own.round = found[2] === "[(" || found[2] === "([";
    }
    boxes.set(id, own);
    return [own, rest.slice(found[0].length)];
  };
  for (const line of lines) {
    const zone = ZONE.exec(line);
    if (zone) {
      zones.push((zone[2] ?? zone[1] ?? "").trim());
      continue;
    }
    if (/^end$/i.test(line)) {
      zones.pop();
      continue;
    }
    if (/^(direction|style|classDef|class|linkStyle)\b/i.test(line)) continue;
    let at = box(line);
    if (!at) return null;
    while (at[1].trim()) {
      const found: RegExpExecArray | null = ARROW.exec(at[1]);
      if (!found) return null;
      const next: [Box, string] | null = box(at[1].slice(found[0].length));
      if (!next) return null;
      arrows.push({
        from: at[0],
        to: next[0],
        label: (found[2] ?? found[3] ?? found[4] ?? "").trim(),
        dotted: found[0].includes("-."),
        lane: null,
      });
      at = next;
    }
  }
  const all = [...boxes.values()];
  if (!all.length || all.length > MOST) return null;

  // Each box goes one step after the ones that lead to it. A loop stops after as many turns as boxes.
  const step = new Map(all.map((each) => [each.id, 0]));
  const back = loops(all, arrows);
  for (let turn = 0; turn < all.length; turn++) {
    for (const each of arrows) {
      if (back.has(each)) continue;
      const least = (step.get(each.from.id) ?? 0) + 1;
      if ((step.get(each.to.id) ?? 0) < least) step.set(each.to.id, least);
    }
  }
  const steps: Box[][] = [];
  for (const each of all) (steps[step.get(each.id) ?? 0] ??= []).push(each);
  const tallest = Math.max(...steps.map((each) => each.length));
  const height = tallest * (BOX.height + GAP.down) - GAP.down;
  steps.forEach((own, i) => {
    const used = own.length * (BOX.height + GAP.down) - GAP.down;
    own.forEach((each, n) => {
      each.x = i * (BOX.width + GAP.across);
      each.y = (height - used) / 2 + n * (BOX.height + GAP.down);
    });
  });
  const width = steps.length * (BOX.width + GAP.across) - GAP.across;
  const round = arrows.filter((each) => inTheWay(all, each));
  // Room for them only when there are some, so any other chart keeps its shape.
  if (!round.length) return { boxes: all, arrows, width, height };
  const side = SIDE + round.length * LANE;
  round.forEach((each, i) => (each.lane = i));
  for (const each of all) each.x += side;
  return {
    boxes: all,
    arrows,
    width: width + side * 2,
    height: height + UNDER + round.length * LANE,
  };
}

/** Whether a line straight from one to the other leads back, or runs behind another box. */
function inTheWay(boxes: readonly Box[], { from, to }: Arrow): boolean {
  if (to.x <= from.x) return true;
  const [x1, y1, x2, y2] = [from.x + BOX.width, from.y, to.x, to.y];
  return boxes.some((box) => {
    if (box.x <= from.x || box.x >= to.x) return false;
    // The line is a curve, so look along it.
    return Array.from({ length: 41 }, (_, i) => i / 40).some((t) => {
      const middle = (x1 + x2) / 2;
      const x = (1 - t) ** 3 * x1 + 3 * (1 - t) * t * middle + t ** 3 * x2;
      const y = y1 + (3 * t * t - 2 * t ** 3) * (y2 - y1);
      return x > box.x - 6 && x < box.x + BOX.width + 6 && Math.abs(y - box.y) < BOX.height / 2 + 6;
    });
  });
}

/** The arrows that lead back to a box they came from. */
function loops(boxes: readonly Box[], arrows: readonly Arrow[]): Set<Arrow> {
  const back = new Set<Arrow>();
  const state = new Map<string, "open" | "done">();
  const visit = (id: string) => {
    state.set(id, "open");
    for (const each of arrows) {
      if (each.from.id !== id) continue;
      const next = state.get(each.to.id);
      if (next === "open") back.add(each);
      else if (!next) visit(each.to.id);
    }
    state.set(id, "done");
  };
  for (const { id } of boxes) if (!state.has(id)) visit(id);
  return back;
}

/** Words over at most two lines of a box. */
export function twoLines(words: string, most = 18): string[] {
  const lines: string[] = [""];
  for (const word of words.split(/\s+/)) {
    const last = lines.at(-1) ?? "";
    if (last && `${last} ${word}`.length > most) lines.push(word);
    else lines[lines.length - 1] = last ? `${last} ${word}` : word;
  }
  const [first = "", ...rest] = lines;
  const second = rest.join(" ");
  if (!second) return [first];
  return [first, second.length > most + 2 ? `${second.slice(0, most)}…` : second];
}

/** Where an arrow runs, and where the words on it go. */
export function arrowPath(
  { from, to, lane }: Pick<Arrow, "from" | "to" | "lane">,
  { boxes, height }: Pick<Flowchart, "boxes" | "height">,
): { path: string; x: number; y: number } {
  const n = (...each: number[]) => each.map(String).join(" ");
  if (lane === null) {
    const [x1, y1] = [from.x + BOX.width, from.y + BOX.height / 2];
    const [x2, y2] = [to.x, to.y + BOX.height / 2];
    const middle = (x1 + x2) / 2;
    return {
      path: `M${n(x1, y1)}C${n(middle, y1, middle, y2, x2 - 2, y2)}`,
      x: middle,
      y: (y1 + y2) / 2 - 7,
    };
  }
  const clear = (box: Box) => !boxes.some((each) => each.x === box.x && each.y > box.y);
  const under = height - 4 - lane * LANE;
  const turn = 8;
  const aside = lane * LANE;
  // Out to the right of the middle and in to the left of it, so one to its own box still shows.
  const out = clear(from)
    ? from.x + BOX.width / 2 + 10 + (aside % 48)
    : from.x + BOX.width + SIDE + aside;
  const back = clear(to) ? to.x + BOX.width / 2 - 10 - (aside % 48) : to.x - SIDE - aside;
  const leaves = clear(from)
    ? `M${n(out, from.y + BOX.height)}`
    : `M${n(from.x + BOX.width, from.y + BOX.height / 2)}Q${n(out, from.y + BOX.height / 2, out, from.y + BOX.height / 2 + turn)}`;
  const arrives = clear(to)
    ? `V${n(to.y + BOX.height + 2)}`
    : `V${n(to.y + BOX.height / 2 + turn)}Q${n(back, to.y + BOX.height / 2, to.x - 2, to.y + BOX.height / 2)}`;
  const across = back > out ? turn : -turn;
  return {
    path: `${leaves}V${n(under - turn)}Q${n(out, under, out + across, under)}H${n(back - across)}Q${n(back, under, back, under - turn)}${arrives}`,
    x: (out + back) / 2,
    y: under - 4,
  };
}

/** What the diagram shows, in words. */
export const inWords = ({ boxes, arrows }: Pick<Flowchart, "boxes" | "arrows">): string =>
  arrows
    .map(({ from, to, label }) => `${from.label} to ${to.label}${label ? `: ${label}` : ""}`)
    .join(". ") || boxes.map((each) => each.label).join(", ");

/** The name of a zone, cut to fit over its box. */
export const short = (words: string, most = 24): string =>
  words.length > most ? `${words.slice(0, most - 1).trimEnd()}…` : words;

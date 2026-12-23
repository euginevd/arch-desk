// Just enough of Mermaid's flowcharts to draw one: boxes, arrows and the words on them. Anything it
// doesn't know makes it answer null, and the page shows the code as it is.

export interface Box {
  id: string;
  label: string;
  /** A store, such as a database. */
  round: boolean;
  x: number;
  y: number;
}
export interface Arrow {
  from: Box;
  to: Box;
  label: string;
  dotted: boolean;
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

const NODE =
  /^\s*([\w-]{1,60})(?:\s*(\[\(|\[\[|\(\[|\(\(|\{\{|\[|\(|\{)\s*"?([^"\]})]{1,120})"?\s*(\)\]|\]\]|\]\)|\)\)|\}\}|\]|\)|\}))?/;
const ARROW =
  /^\s*(?:(<?-->|<?==>|<?-\.->|---)(?:\|\s*"?([^|"]{0,80})"?\s*\|)?|--\s+"?([^-"]{1,80}?)"?\s+-->|-\.\s+"?([^."]{1,80}?)"?\s+\.->)/;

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
  const arrows: Arrow[] = [];
  const box = (rest: string): [Box, string] | null => {
    const found = NODE.exec(rest);
    const id = found?.[1];
    if (!found || !id) return null;
    const own = boxes.get(id) ?? { id, label: id, round: false, x: 0, y: 0 };
    if (found[3]) {
      own.label = found[3].replace(/<br\s*\/?>/gi, " ").trim();
      own.round = found[2] === "[(" || found[2] === "([";
    }
    boxes.set(id, own);
    return [own, rest.slice(found[0].length)];
  };
  for (const line of lines) {
    if (/^(subgraph\b|end$|direction\b|style\b|classDef\b|class\b|linkStyle\b)/i.test(line))
      continue;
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
  return {
    boxes: all,
    arrows,
    width: steps.length * (BOX.width + GAP.across) - GAP.across,
    height,
  };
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

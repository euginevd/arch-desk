import type { ThreatModel } from "../../api";

// Where each part of a threat model's picture goes. The flows say what's connected, so the systems
// line up from left to right in the order the data reaches them. Across is in percent of the
// picture, and down is in pixels, so the words keep their size when the picture gets narrower.

type Flow = ThreatModel["flows"][number];

const ROW = 156;
/** Room for one line under the systems, for data that goes back or past one. */
const LANE = 96;
/** The least room between two labels in the same gap. */
const APART = 108;

export interface Box {
  name: string;
  left: number;
  width: number;
  /** The middle of it. */
  y: number;
}
export interface Line {
  /** Everything that moves this way between these two. */
  flows: Flow[];
  /** The ids of the trust boundaries it crosses. */
  crosses: string[];
  path: string;
  /** Where its words go. */
  x: number;
  y: number;
  /** Where the arrow ends, and which way it points there. */
  end: { x: number; y: number; up: boolean };
}
export interface Layout {
  boxes: Box[];
  lines: Line[];
  height: number;
  columns: number;
}

/** "The photo store" and "Photo store" are one system. */
const key = (name: string) =>
  name
    .trim()
    .toLowerCase()
    .replace(/^(the|a|an) /, "");

/** How many steps in each system is. Data that comes back doesn't push anything along. */
function ranks(names: readonly string[], edges: readonly (readonly [string, string])[]) {
  const ahead = new Map<string, string[]>(names.map((name) => [name, []]));
  const state = new Map<string, "on" | "done">();
  const order: string[] = [];
  const visit = (name: string) => {
    state.set(name, "on");
    for (const [from, to] of edges) {
      if (from !== name || state.get(to) === "on") continue;
      ahead.get(name)?.push(to);
      if (!state.has(to)) visit(to);
    }
    state.set(name, "done");
    order.unshift(name);
  };
  for (const name of names) if (!state.has(name)) visit(name);
  const rank = new Map<string, number>(names.map((name) => [name, 0]));
  for (const name of order) {
    for (const to of ahead.get(name) ?? []) {
      rank.set(to, Math.max(rank.get(to) ?? 0, (rank.get(name) ?? 0) + 1));
    }
  }
  return rank;
}

export function layOut(flows: readonly Flow[]): Layout {
  const names = new Map<string, string>();
  const groups = new Map<string, { from: string; to: string; flows: Flow[] }>();
  for (const flow of flows) {
    const [from, to] = [key(flow.from), key(flow.to)];
    if (!names.has(from)) names.set(from, flow.from);
    if (!names.has(to)) names.set(to, flow.to);
    const id = JSON.stringify([from, to]);
    const group = groups.get(id) ?? { from, to, flows: [] };
    group.flows.push(flow);
    groups.set(id, group);
  }
  const rank = ranks(
    [...names.keys()],
    [...groups.values()].map(({ from, to }) => [from, to] as const),
  );
  const columns = Math.max(0, ...rank.values()) + 1;
  // The gaps are a bit wider than the boxes, because the words are in them.
  const width = Math.min(100 / (columns + (columns - 1) * 1.15), 34);
  const gap = columns > 1 ? (100 - columns * width) / (columns - 1) : 0;
  const start = columns > 1 ? 0 : (100 - width) / 2;
  const byColumn = Array.from({ length: columns }, (_, at) =>
    [...names.keys()].filter((name) => rank.get(name) === at),
  );
  const rows = Math.max(...byColumn.map((each) => each.length));
  const boxes = new Map<string, Box>();
  byColumn.forEach((column, at) => {
    column.forEach((name, row) => {
      boxes.set(name, {
        name: names.get(name) ?? name,
        left: start + at * (width + gap),
        width,
        y: (row + 0.5 + (rows - column.length) / 2) * ROW,
      });
    });
  });

  let floor = rows * ROW;
  const taken = new Map<number, number[]>();
  const lines = [...groups.values()].flatMap(({ from, to, flows: own }): Line[] => {
    const [a, b] = [boxes.get(from), boxes.get(to)];
    if (!a || !b) return [];
    const crosses = [...new Set(own.flatMap((each) => each.boundary ?? []))];
    const column = rank.get(from) ?? 0;
    if ((rank.get(to) ?? 0) === column + 1) {
      const [x1, x2] = [a.left + a.width, b.left];
      const x = (x1 + x2) / 2;
      const others = taken.get(column) ?? [];
      let y = (a.y + b.y) / 2;
      while (others.some((each) => Math.abs(each - y) < APART)) y += APART;
      taken.set(column, [...others, y]);
      floor = Math.max(floor, y + ROW / 2);
      const n = (value: number) => value.toFixed(2);
      return [
        {
          ...{ flows: own, crosses, x, y, end: { x: x2, y: b.y, up: false } },
          path: `M${n(x1)} ${n(a.y)} C${n((x1 + x) / 2)} ${n(a.y)} ${n((x1 + x) / 2)} ${n(y)} ${n(x)} ${n(y)} S${n((x + x2) / 2)} ${n(b.y)} ${n(x2)} ${n(b.y)}`,
        },
      ];
    }
    // It goes back, past a system or round to where it started, so it runs underneath.
    const [x1, x2] = [a.left + a.width * 0.35, b.left + b.width * 0.65];
    const y = floor + LANE / 2 - 14;
    floor += LANE;
    return [
      {
        ...{ flows: own, crosses, x: (x1 + x2) / 2, y, end: { x: x2, y: b.y + 34, up: true } },
        path: `M${x1.toFixed(2)} ${String(a.y)} V${String(y)} H${x2.toFixed(2)} V${String(b.y + 34)}`,
      },
    ];
  });
  return { boxes: [...boxes.values()], lines, height: floor, columns };
}

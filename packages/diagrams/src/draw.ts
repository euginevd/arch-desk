import { arrowPath, BOX, type Flowchart, inWords, short, twoLines } from "./flowchart.ts";

// Draws a flowchart as an SVG of its own, for a file someone downloads. The web app draws the same
// shapes as part of its page. Every word is escaped, and the SVG has nothing in it that runs or loads.

const INK = "#1b2322";
const INK_2 = "#56615e";
const LINE = "#ccd5d2";
const TEAL = "#0b6b74";
/** Room round the edge, with space above for the name of a zone. */
const EDGE = 24;

const escape = (words: string) =>
  words
    // XML can't hold these at all.
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]|\p{Surrogate}/gu, "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

function lines(words: readonly string[], x: number, step: number, up: number): string {
  return words
    .map(
      (line, i) =>
        `<tspan x="${String(x)}" dy="${String(i ? step : words.length > 1 ? -up : 0)}">${escape(line)}</tspan>`,
    )
    .join("");
}

export function drawFlowchart(chart: Flowchart): string {
  const { boxes, arrows, width, height } = chart;
  const [wide, tall] = [width + EDGE * 2, height + EDGE * 2];
  const drawn = [
    ...arrows.map((arrow) => {
      const { path } = arrowPath(arrow, chart);
      return `<path d="${path}" fill="none" stroke="${INK_2}" stroke-width="1.4"${arrow.dotted ? ' stroke-dasharray="4 4"' : ""} marker-end="url(#end)"/>`;
    }),
    ...boxes.map((box) => {
      const x = box.x + BOX.width / 2;
      const words = twoLines(box.label);
      return [
        box.zone &&
          `<text x="${String(box.x + 4)}" y="${String(box.y - 5)}" font-size="10" fill="${TEAL}">${escape(short(box.zone))}</text>`,
        `<rect x="${String(box.x)}" y="${String(box.y)}" width="${String(BOX.width)}" height="${String(BOX.height)}" rx="${box.round ? "25" : "11"}" fill="#ffffff" stroke="${LINE}" stroke-width="1.2"/>`,
        `<text x="${String(x)}" y="${String(box.y + BOX.height / 2 + 4.5)}" font-size="13" font-weight="700" fill="${INK}" text-anchor="middle">${lines(words, x, 15, 7.5)}</text>`,
      ].join("");
    }),
    // Last, with a white edge, so a line never runs through the words.
    ...arrows.flatMap((arrow) => {
      if (!arrow.label) return [];
      const { x, y } = arrowPath(arrow, chart);
      return `<text x="${String(x)}" y="${String(y)}" font-size="11" fill="${INK_2}" stroke="#ffffff" stroke-width="3" paint-order="stroke" text-anchor="middle">${lines(twoLines(arrow.label, 16), x, 12, 12)}</text>`;
    }),
  ].join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${String(wide)}" height="${String(tall)}" viewBox="${String(-EDGE)} ${String(-EDGE)} ${String(wide)} ${String(tall)}" font-family="Plus Jakarta Sans, sans-serif" role="img"><title>${escape(inWords(chart))}</title><defs><marker id="end" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0.5 7.5 4 0 7.5z" fill="${INK_2}"/></marker></defs><rect x="${String(-EDGE)}" y="${String(-EDGE)}" width="${String(wide)}" height="${String(tall)}" fill="#ffffff"/>${drawn}</svg>`;
}

import { lighterCopy } from "@arch-desk/diagrams/picture";

// Draws the made-up pictures. Each one goes through the app's own copy step, so the model sees the
// same kind of PNG it would from a person.

/** Words written on the picture, outside the boxes. */
export interface Note {
  text: readonly string[];
  x: number;
  y: number;
  size?: number;
  colour?: string;
  turned?: boolean;
}
export interface Scene {
  boxes: readonly { id: string; label: string; x: number; y: number; store?: boolean }[];
  arrows: readonly { from: string; to: string; label?: string }[];
  notes?: readonly Note[];
}

const W = 190;
const H = 70;
const safe = (text: string) =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll('"', "&quot;");

export function svgOf({ boxes, arrows, notes = [] }: Scene): string {
  const at = (id: string) => {
    const found = boxes.find((each) => each.id === id);
    if (!found) throw new Error(`There's no box called ${id}.`);
    return found;
  };
  const font = 'font-family="Inter, Arial, sans-serif"';
  return [
    '<svg xmlns="http://www.w3.org/2000/svg" width="1100" height="640" viewBox="0 0 1100 640">',
    '<defs><marker id="tip" markerWidth="12" markerHeight="12" refX="10" refY="5" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="#222"/></marker></defs>',
    '<rect width="1100" height="640" fill="#ffffff"/>',
    ...arrows.map(({ from, to, label }) => {
      const [a, b] = [at(from), at(to)];
      const across = Math.abs(a.x - b.x) > Math.abs(a.y - b.y);
      const right = a.x < b.x;
      const down = a.y < b.y;
      const [x1, y1] = across ? [a.x + (right ? W : 0), a.y + H / 2] : [a.x + W / 2, a.y + H];
      const [x2, y2] = across
        ? [b.x + (right ? 0 : W), b.y + H / 2]
        : [b.x + W / 2, b.y + (down ? 0 : H)];
      const line = `<line x1="${String(x1)}" y1="${String(y1)}" x2="${String(x2)}" y2="${String(y2)}" stroke="#222" stroke-width="2" marker-end="url(#tip)"/>`;
      const words = label
        ? `<text x="${String((x1 + x2) / 2 + (across ? 0 : 10))}" y="${String((y1 + y2) / 2 - 8)}" ${font} font-size="15" text-anchor="${across ? "middle" : "start"}" fill="#222">${safe(label)}</text>`
        : "";
      return line + words;
    }),
    ...boxes.map(
      ({ label, x, y, store }) =>
        `<rect x="${String(x)}" y="${String(y)}" width="${String(W)}" height="${String(H)}" rx="${store ? "30" : "4"}" fill="#eef3fb" stroke="#222" stroke-width="2"/><text x="${String(x + W / 2)}" y="${String(y + H / 2 + 6)}" ${font} font-size="18" text-anchor="middle" fill="#111">${safe(label)}</text>`,
    ),
    ...notes.flatMap(({ text, x, y, size = 16, colour = "#222", turned }) =>
      text.map((line, i) => {
        const down = y + i * size * 1.4;
        const turn = turned ? ` transform="rotate(-90 ${String(x)} ${String(y)})"` : "";
        return `<text x="${String(x)}" y="${String(down)}" ${font} font-size="${String(size)}" fill="${colour}"${turn}>${safe(line)}</text>`;
      }),
    ),
    "</svg>",
  ].join("\n");
}

export const pngOf = async (scene: Scene): Promise<Uint8Array> =>
  (await lighterCopy("Picture.svg", new TextEncoder().encode(svgOf(scene)))).png;

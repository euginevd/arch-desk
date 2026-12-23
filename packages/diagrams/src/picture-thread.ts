import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parentPort, workerData } from "node:worker_threads";
import { crc32, deflateSync } from "node:zlib";
import { initWasm, Resvg } from "@resvg/resvg-wasm";
import { pictureSize } from "./picture-size.ts";

// Draws one picture and ends (picture.ts). It has no network, and the drawing itself runs in
// WebAssembly, which can't reach files or anything else on the computer.

export interface PictureJob {
  is: "svg" | "photo";
  bytes: Uint8Array;
  most: { pixels: number; side: number };
}
export type PictureAnswer =
  | { ok: true; png: Uint8Array; width: number; height: number }
  | { ok: false; why: "broken" | "big" };

/** How sharp a drawing is made, when that still fits. */
const SHARP = 2;

const font = (name: string) =>
  readFileSync(fileURLToPath(new URL(`../fonts/${name}.ttf`, import.meta.url)));

async function draw({ is, bytes, most }: PictureJob): Promise<PictureAnswer> {
  await initWasm(
    readFileSync(fileURLToPath(import.meta.resolve("@resvg/resvg-wasm/index_bg.wasm"))),
  );
  if (is === "photo") return photo(bytes, most);
  const options = {
    background: "#ffffff",
    font: {
      fontBuffers: [font("PlusJakartaSans-Regular"), font("PlusJakartaSans-Bold")],
      defaultFontFamily: "Plus Jakarta Sans",
      sansSerifFamily: "Plus Jakarta Sans",
    },
  };
  const source = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  const { width, height } = new Resvg(source, options);
  if (!(width > 0 && height > 0)) return { ok: false, why: "broken" };
  // A drawing has no size of its own, so it's drawn to fit, and never at the size it asks for.
  const zoom = Math.min(SHARP, most.side / Math.max(width, height));
  const drawn = new Resvg(source, { ...options, fitTo: { mode: "zoom", value: zoom } }).render();
  return {
    ok: true,
    png: Uint8Array.from(drawn.asPng()),
    width: drawn.width,
    height: drawn.height,
  };
}

/** What puts each of Exif's eight ways up the right way, for a picture this wide and tall. */
const TURNS: Record<number, (w: number, h: number) => string> = {
  2: (w) => `-1 0 0 1 ${String(w)} 0`,
  3: (w, h) => `-1 0 0 -1 ${String(w)} ${String(h)}`,
  4: (_w, h) => `1 0 0 -1 0 ${String(h)}`,
  5: () => "0 1 1 0 0 0",
  6: (_w, h) => `0 1 -1 0 ${String(h)} 0`,
  7: (w, h) => `0 -1 -1 0 ${String(h)} ${String(w)}`,
  8: (w) => `0 -1 1 0 0 ${String(w)}`,
};

function photo(bytes: Uint8Array, most: PictureJob["most"]): PictureAnswer {
  const size = pictureSize(bytes);
  if (!size) return { ok: false, why: "broken" };
  if (size.width * size.height > most.pixels) return { ok: false, why: "big" };
  const { width: w, height: h, turned, type } = size;
  const [wide, tall] = turned > 4 ? [h, w] : [w, h];
  const turn = TURNS[turned]?.(w, h);
  const data = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString("base64");
  const drawn = new Resvg(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${String(wide)}" height="${String(tall)}"><image width="${String(w)}" height="${String(h)}" preserveAspectRatio="none"${turn ? ` transform="matrix(${turn})"` : ""} href="data:image/${type};base64,${data}"/></svg>`,
    // Clear where nothing was drawn, which is how a file that can't be read shows itself.
    {},
  ).render();
  const { pixels } = drawn;
  if (pixels.every((value) => value === 0)) return { ok: false, why: "broken" };
  return { ok: true, ...shrunk(pixels, wide, tall, most.side) };
}

/** Each new pixel is the average of the ones it covers, so thin lines and small words stay. */
function shrunk(pixels: Uint8Array, wide: number, tall: number, side: number) {
  const scale = Math.max(1, Math.max(wide, tall) / side);
  const [width, height] = [Math.round(wide / scale) || 1, Math.round(tall / scale) || 1];
  const across = Array.from({ length: width + 1 }, (_, x) => Math.floor((x * wide) / width));
  // Three colours a pixel, and a byte at the start of each line that says it's stored as it is.
  const line = width * 3 + 1;
  const out = Buffer.alloc(line * height);
  const sums = new Float64Array(width * 3);
  for (let y = 0; y < height; y++) {
    const [top, end] = [Math.floor((y * tall) / height), Math.floor(((y + 1) * tall) / height)];
    sums.fill(0);
    for (let row = top; row < end; row++) {
      for (let x = 0; x < width; x++) {
        for (let from = across[x] ?? 0; from < (across[x + 1] ?? 0); from++) {
          const at = (row * wide + from) * 4;
          const seen = (pixels[at + 3] ?? 0) / 255;
          for (let c = 0; c < 3; c++) {
            // On white, where the picture is clear.
            sums[x * 3 + c] =
              (sums[x * 3 + c] ?? 0) + (pixels[at + c] ?? 0) * seen + 255 * (1 - seen);
          }
        }
      }
    }
    for (let x = 0; x < width; x++) {
      const many = (end - top) * ((across[x + 1] ?? 0) - (across[x] ?? 0));
      for (let c = 0; c < 3; c++) {
        out[y * line + 1 + x * 3 + c] = Math.round((sums[x * 3 + c] ?? 0) / many);
      }
    }
  }
  return { png: png(out, width, height), width, height };
}

function png(lines: Buffer, width: number, height: number): Uint8Array {
  const part = (name: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(name, "latin1"), data]);
    const ends = Buffer.alloc(8);
    ends.writeUInt32BE(data.length, 0);
    ends.writeUInt32BE(crc32(body), 4);
    return Buffer.concat([ends.subarray(0, 4), body, ends.subarray(4)]);
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  // Eight bits a colour, and three colours.
  head.set([8, 2, 0, 0, 0], 8);
  return Uint8Array.from(
    Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      part("IHDR", head),
      part("IDAT", deflateSync(lines)),
      part("IEND", Buffer.alloc(0)),
    ]),
  );
}

const answer = await draw(workerData as PictureJob).catch((): PictureAnswer => ({
  ok: false,
  why: "broken",
}));
parentPort?.postMessage(answer);

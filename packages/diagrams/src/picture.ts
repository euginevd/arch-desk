import { Worker } from "node:worker_threads";
import { drawFlowchart } from "./draw.ts";
import { flowchart } from "./flowchart.ts";
import type { PictureAnswer, PictureJob } from "./picture-thread.ts";

// Pictures people send, turned into a plain PNG our own code made. The file itself is never shown:
// an SVG can carry code, and a photo can carry where it was taken. Each one is drawn in WebAssembly,
// in a thread with none of the server's keys and little time, so a hostile file reaches nothing.

export const PICTURE_LIMITS = {
  /** The most a picture can unpack to. A small file can hold a huge one. */
  pixels: 40_000_000,
  /** The longest side of the lighter copy. */
  side: 2000,
} as const;

const SECONDS = 20;
/** One big photo takes a few hundred megabytes while it's open. */
const AT_ONCE = 1;
let running = 0;
const queue: (() => void)[] = [];

/** The picture can't be used, in words that go after its name. */
export class BadPicture extends Error {}

export interface Picture {
  png: Uint8Array;
  width: number;
  height: number;
}

const WHY = {
  broken: "isn't a picture that can be read. Save it again as PNG or JPEG",
  big: "is too large to open. Save it smaller, under 40 million pixels",
} as const;

async function draw(job: PictureJob): Promise<PictureAnswer> {
  if (running >= AT_ONCE) await new Promise<void>((go) => queue.push(go));
  else running++;
  try {
    return await new Promise<PictureAnswer>((resolve) => {
      const thread = new Worker(new URL("./picture-thread.ts", import.meta.url), {
        workerData: job,
        env: {},
        stderr: true,
        stdout: true,
      });
      const end = (answer: PictureAnswer) => {
        clearTimeout(timer);
        void thread.terminate();
        resolve(answer);
      };
      const broken = () => {
        end({ ok: false, why: "broken" });
      };
      const timer = setTimeout(broken, SECONDS * 1000);
      thread.once("message", end);
      thread.once("error", broken);
      thread.once("exit", broken);
    });
  } finally {
    const next = queue.shift();
    if (next) next();
    else running--;
  }
}

export const isPicture = (name: string) => /\.(png|jpe?g|svg)$/i.test(name);

/** The lighter copy of a PNG, a JPEG or an SVG, as a PNG with nothing else in it. */
export async function lighterCopy(
  name: string,
  bytes: Uint8Array,
  side: number = PICTURE_LIMITS.side,
): Promise<Picture> {
  const answer = await draw({
    is: /\.svg$/i.test(name) ? "svg" : "photo",
    bytes: Uint8Array.from(bytes),
    most: { ...PICTURE_LIMITS, side },
  });
  if (!answer.ok) throw new BadPicture(`${name} ${WHY[answer.why]}.`);
  return { png: answer.png, width: answer.width, height: answer.height };
}

/** A Mermaid flowchart as a sharp PNG, for a file, or null when it's one we can't draw. */
export async function diagramPng(code: string): Promise<Picture | null> {
  const chart = flowchart(code);
  if (!chart) return null;
  const answer = await draw({
    is: "svg",
    bytes: new TextEncoder().encode(drawFlowchart(chart)),
    most: PICTURE_LIMITS,
  });
  return answer.ok ? { png: answer.png, width: answer.width, height: answer.height } : null;
}

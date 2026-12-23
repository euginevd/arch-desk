import { Worker } from "node:worker_threads";
import { guideFromWord } from "./guide.ts";
import type { DesignFile } from "./intake.ts";
import { checkFile, Unsafe } from "./file-safety.ts";
import { DESIGN_LIMITS, readDesignFile, Unreadable } from "./read-file.ts";
import type { PdfAnswer, PdfLine } from "./pdf-words.ts";

// A PDF as text, for the checks that call no model. The agents get the PDF itself as well, with its
// diagrams. The file comes from outside, so it's read in a thread with little memory and little time,
// and one that hangs or grows is stopped without holding up the server.

const SECONDS = 20;
const MEGABYTES = 512;
/** Two at once is plenty, and keeps a burst of big files from using all the memory. */
const AT_ONCE = 2;
let running = 0;
const queue: (() => void)[] = [];

async function inTurn<T>(work: () => Promise<T>): Promise<T> {
  if (running >= AT_ONCE) await new Promise<void>((go) => queue.push(go));
  else running++;
  try {
    return await work();
  } finally {
    const next = queue.shift();
    if (next) next();
    else running--;
  }
}

const askThread = (bytes: Uint8Array) =>
  new Promise<PdfAnswer>((resolve) => {
    const thread = new Worker(new URL("./pdf-words.ts", import.meta.url), {
      workerData: Uint8Array.from(bytes),
      resourceLimits: { maxOldGenerationSizeMb: MEGABYTES },
      // It needs none of the server's keys.
      env: {},
      stderr: true,
      stdout: true,
    });
    const end = (answer: PdfAnswer) => {
      clearTimeout(timer);
      void thread.terminate();
      resolve(answer);
    };
    const timer = setTimeout(() => {
      end({ ok: false, why: "broken" });
    }, SECONDS * 1000);
    thread.once("message", end);
    thread.once("error", () => {
      end({ ok: false, why: "broken" });
    });
    thread.once("exit", () => {
      end({ ok: false, why: "broken" });
    });
  });

const WHY = {
  locked: "has a password on it. Save it without one and send it again",
  broken: "isn't a PDF that can be read. Export it again, or send it as Word or Markdown",
  long: "is too long to review as one design. Send only the design itself",
} as const;

/** What it would do when someone opens it. */
const DOES = {
  script: "has a script in it that can run when it's opened",
  program: "starts another program when it's opened",
  sends: "sends something out when it's opened",
  file: "has another file packed inside it",
} as const;

/** A numbered heading, such as "3.2 Hosting". */
const NUMBERED = /^\d{1,2}(?:\.\d{1,2}){0,3}\.?\s+[A-Z][^.!?]{1,70}$/;

/** Lines as Markdown. A heading is a short line that's bigger than most of the words, or numbered. */
function markdown(lines: readonly PdfLine[]): string {
  const weight = new Map<number, number>();
  for (const { size, words } of lines) {
    const key = Math.round(size * 2) / 2;
    weight.set(key, (weight.get(key) ?? 0) + words.length);
  }
  const usual = [...weight].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0;
  const sizes = [...weight.keys()].filter((size) => size >= usual * 1.12).sort((a, b) => b - a);
  // A heading at the top or foot of every page is the page's, not the design's.
  const seen = new Map<string, Set<number>>();
  for (const { words, page } of lines) {
    const key = words.replace(/\d+/g, "#");
    seen.set(key, (seen.get(key) ?? new Set()).add(page));
  }
  const pages = new Set(lines.map((line) => line.page)).size;
  const repeats = (words: string) =>
    pages > 2 && (seen.get(words.replace(/\d+/g, "#"))?.size ?? 0) > pages / 2;
  let out = "";
  let before: PdfLine | null = null;
  for (const line of lines) {
    if (repeats(line.words)) continue;
    const level = sizes.indexOf(Math.round(line.size * 2) / 2);
    const big = level >= 0 && line.words.length <= 100 && /\p{L}/u.test(line.words);
    if (big || NUMBERED.test(line.words)) {
      out += `\n\n${"#".repeat(big ? Math.min(level + 1, 6) : Math.min(sizes.length + 1, 6))} ${line.words}\n\n`;
      before = null;
      continue;
    }
    // A template's own guide that nobody replaced. It says nothing about the design.
    const guide = guideFromWord(line.words);
    if (guide !== line.words) {
      out += `\n\n${guide}\n\n`;
      before = null;
      continue;
    }
    const words = line.words.replace(/^[•●▪◦‣]\s*/, "- ");
    // A line that starts afresh begins a paragraph. Any other carries on the one before.
    const ends = before && /[.:!?]$/.test(before.words);
    out += words.startsWith("- ") ? `\n${words}` : before && !ends ? ` ${words}` : `\n\n${words}`;
    before = line;
  }
  return out.replace(/\n{3,}/g, "\n\n").trim();
}

async function readPdf(name: string, bytes: Uint8Array): Promise<DesignFile> {
  checkFile(name, bytes);
  const answer = await inTurn(() => askThread(bytes));
  if (!answer.ok) throw new Unreadable(`${name} ${WHY[answer.why]}.`);
  if (answer.does) {
    throw new Unsafe(`${name} ${DOES[answer.does]}. Print it to a new PDF, and send that one.`);
  }
  const text = markdown(answer.lines)
    .replaceAll("\0", "")
    .replace(/\p{Surrogate}/gu, "\ufffd");
  if (!text) {
    throw new Unreadable(
      `${name} has no words that can be read, only pictures. Export it from the program it was written in.`,
    );
  }
  if (text.length > DESIGN_LIMITS.text) {
    throw new Unreadable(
      `${name} is too long to review as one design. Send only the design itself.`,
    );
  }
  return {
    name,
    text,
    pages: answer.pages,
    pictures: answer.pictures,
    unseen: answer.unseen,
    buried: answer.buried,
    edges: answer.edges,
  };
}

export const isPdf = (name: string) => /\.pdf$/i.test(name);

/** Any file a design can be sent as. A PDF takes a moment, and the rest are read at once. */
export const readAnyFile = async (name: string, bytes: Uint8Array): Promise<DesignFile> =>
  isPdf(name) ? readPdf(name, bytes) : readDesignFile(name, bytes);

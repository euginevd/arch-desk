import { inflateSync } from "node:zlib";
import { parentPort, workerData } from "node:worker_threads";
import { getDocumentProxy, getResolvedPDFJS } from "unpdf";

// Reads one PDF, in a thread of its own (pdf.ts). It pulls out the words, line by line, with how big
// they are, and which of them don't show on the page. Nothing in the file runs or is fetched.

export interface PdfLine {
  words: string;
  size: number;
  page: number;
}
export type PdfAnswer =
  | {
      ok: true;
      pages: number;
      lines: PdfLine[];
      unseen: string[];
      pictures: boolean;
      buried: string[];
      edges: string[];
      does: Does | null;
    }
  | { ok: false; why: "locked" | "broken" | "long" };

/** What a PDF would do besides show its pages. */
export type Does = "script" | "program" | "sends" | "file";

/** More than this isn't one design. */
export const PDF_PAGES = 150;

interface Item {
  str: string;
  transform: number[];
  width: number;
  height: number;
  hasEOL: boolean;
}
type Page = Awaited<ReturnType<Awaited<ReturnType<typeof getDocumentProxy>>["getPage"]>>;

/** Only the letters and numbers, so gaps don't matter. */
const bare = (words: string) => words.normalize("NFKC").replace(/[^\p{L}\p{N}]/gu, "");

/** A page's items as lines. A gap wider than a space puts one in. */
function linesOf(items: readonly Item[], page: number): PdfLine[] {
  const lines: PdfLine[] = [];
  let now: { words: string; size: number; y: number; right: number } | null = null;
  const end = () => {
    if (now?.words.trim()) lines.push({ words: now.words.trim(), size: now.size, page });
    now = null;
  };
  for (const item of items) {
    const [, , , , x = 0, y = 0] = item.transform;
    const size = Math.abs(item.transform[3] ?? 0) || item.height;
    if (now && item.str.trim() && Math.abs(now.y - y) > Math.max(2, size * 0.5)) end();
    if (item.str) {
      if (now) {
        const gap = x - now.right > size * 0.2 && !/\s$/.test(now.words) && !/^\s/.test(item.str);
        now.words += (gap ? " " : "") + item.str;
        if (item.str.trim()) now.size = Math.max(now.size, size);
        now.right = x + item.width;
      } else now = { words: item.str, size, y, right: x + item.width };
    }
    if (item.hasEOL) end();
  }
  end();
  return lines;
}

/**
 * The words on a page that a person wouldn't see: drawn in white, or not drawn at all. White words on
 * a dark box do show, so this only says where to look. A scanned page has its words behind the picture
 * like that, so a page where nothing shows isn't counted.
 */
async function unseenOn(
  page: Page,
  ops: Record<string, number>,
): Promise<[string, boolean, string[]]> {
  const { fnArray, argsArray } = await page.getOperatorList();
  let [white, mode, shows, pictures] = [false, 0, false, false];
  const saved: [boolean, number][] = [];
  let hidden = "";
  const drawn: string[] = [];
  fnArray.forEach((fn: number, i: number) => {
    const args = argsArray[i] as unknown[] | null;
    if (fn === ops.save) saved.push([white, mode]);
    else if (fn === ops.restore) [white, mode] = saved.pop() ?? [false, 0];
    else if (fn === ops.setTextRenderingMode) mode = Number(args?.[0]);
    else if (fn === ops.setFillRGBColor) white = /^#(?:[ef][0-9a-f]){3}$/i.test(String(args?.[0]));
    else if (fn === ops.paintImageXObject || fn === ops.paintInlineImageXObject) pictures = true;
    else if (fn === ops.showText) {
      const words = ((args?.[0] ?? []) as (number | { unicode?: string } | null)[])
        .map((each) =>
          each && typeof each === "object" ? (each.unicode ?? "") : Number(each) < -200 ? " " : "",
        )
        .join("");
      drawn.push(words);
      if (white || mode === 3) hidden += `${words}\n`;
      else if (words.trim()) shows = true;
    }
  });
  return [shows ? hidden.trim() : "", pictures, drawn];
}

const NAMES: readonly (readonly [Does, RegExp])[] = [
  ["program", /\/Launch\b/],
  ["script", /\/JavaScript\b/],
  ["sends", /\/(?:SubmitForm|ImportData)\b/],
  ["file", /\/(?:EmbeddedFiles?|RichMedia|FileAttachment)\b/],
];

/**
 * Whether anything in it runs, starts something or carries another file. A PDF can spell a name in
 * code, and can pack its objects, so both are undone first. The library is asked as well, because it
 * can open what this can't.
 */
async function doesMore(
  bytes: Uint8Array,
  pdf: Awaited<ReturnType<typeof getDocumentProxy>>,
): Promise<Does | null> {
  let room = 20_000_000;
  let objects = "";
  // A picture's bytes can spell anything by chance, so only the objects are read.
  for (const part of Buffer.from(bytes).toString("latin1").split("endstream")) {
    const start = /\bstream\r?\n/.exec(part);
    const head = start ? part.slice(0, start.index) : part;
    objects += `${head}\n`;
    if (!start || !/\/ObjStm\b/.test(head) || room <= 0) continue;
    try {
      const open = inflateSync(Buffer.from(part.slice(start.index + start[0].length), "latin1"), {
        maxOutputLength: room,
      });
      room -= open.length;
      objects += `${open.toString("latin1")}\n`;
    } catch {
      // Locked, or packed another way. The library's answer below still counts.
    }
  }
  const plain = objects.replace(/#([0-9a-f]{2})/gi, (_, code: string) =>
    String.fromCharCode(parseInt(code, 16)),
  );
  const named = NAMES.find(([, name]) => name.test(plain))?.[0];
  if (named) return named;
  if (await pdf.getJSActions()) return "script";
  return Object.keys((await pdf.getAttachments()) ?? {}).length ? "file" : null;
}

async function read(bytes: Uint8Array): Promise<PdfAnswer> {
  let pdf;
  // The library takes the bytes for itself.
  const copy = Uint8Array.from(bytes);
  try {
    pdf = await getDocumentProxy(bytes, {
      useSystemFonts: false,
      disableFontFace: true,
      enableXfa: false,
      stopAtErrors: false,
      verbosity: 0,
    });
  } catch (error) {
    const locked = error instanceof Error && error.name === "PasswordException";
    return { ok: false, why: locked ? "locked" : "broken" };
  }
  if (pdf.numPages > PDF_PAGES) return { ok: false, why: "long" };
  const does = await doesMore(copy, pdf);
  const { OPS } = await getResolvedPDFJS();
  const lines: PdfLine[] = [];
  const unseen: string[] = [];
  const edges: string[] = [];
  const buried: string[] = [];
  const { info } = await pdf.getMetadata().catch(() => ({ info: {} }));
  for (const each of ["Title", "Subject", "Keywords"]) {
    const said = (info as Record<string, unknown>)[each];
    if (typeof said === "string" && said.trim()) edges.push(said.trim());
  }
  unseen.push(...edges);
  let pictures = false;
  for (let n = 1; n <= pdf.numPages; n++) {
    const page = await pdf.getPage(n);
    const { items } = await page.getTextContent();
    const own = linesOf(
      items.filter((each) => "str" in each),
      n,
    );
    lines.push(...own);
    edges.push(...[...own.slice(0, 2), ...own.slice(-2)].map((each) => each.words));
    // Notes stuck on the page. They don't print, and the agents get the file with them in it.
    for (const note of (await page.getAnnotations()) as { contentsObj?: { str?: string } }[]) {
      if (note.contentsObj?.str?.trim()) unseen.push(note.contentsObj.str);
    }
    const [hidden, drawn, all] = await unseenOn(page, OPS);
    if (hidden) unseen.push(hidden);
    // Too small for anyone to read, or drawn off the edge, which the library leaves out.
    const kept = bare(own.map((each) => each.words).join(""));
    buried.push(
      ...own.filter((each) => each.size < 3).map((each) => each.words),
      // A long line can run off the side, and that isn't hiding.
      ...all.filter((words) => bare(words).length > 3 && !kept.includes(bare(words).slice(0, 12))),
    );
    pictures ||= drawn;
    page.cleanup();
  }
  return {
    ok: true,
    pages: pdf.numPages,
    lines,
    unseen: [...unseen, ...buried],
    buried,
    pictures,
    edges,
    does,
  };
}

parentPort?.postMessage(
  await read(workerData as Uint8Array).catch((): PdfAnswer => ({ ok: false, why: "broken" })),
);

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
  | { ok: true; pages: number; lines: PdfLine[]; unseen: string[]; pictures: boolean }
  | { ok: false; why: "locked" | "broken" | "long" };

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
async function unseenOn(page: Page, ops: Record<string, number>): Promise<[string, boolean]> {
  const { fnArray, argsArray } = await page.getOperatorList();
  let [white, mode, shows, pictures] = [false, 0, false, false];
  const saved: [boolean, number][] = [];
  let hidden = "";
  fnArray.forEach((fn: number, i: number) => {
    const args = argsArray[i] as unknown[] | null;
    if (fn === ops.save) saved.push([white, mode]);
    else if (fn === ops.restore) [white, mode] = saved.pop() ?? [false, 0];
    else if (fn === ops.setTextRenderingMode) mode = Number(args?.[0]);
    else if (fn === ops.setFillRGBColor) white = /^#f.f.f.$/i.test(String(args?.[0]));
    else if (fn === ops.paintImageXObject || fn === ops.paintInlineImageXObject) pictures = true;
    else if (fn === ops.showText) {
      const words = ((args?.[0] ?? []) as (number | { unicode?: string } | null)[])
        .map((each) =>
          each && typeof each === "object" ? (each.unicode ?? "") : Number(each) < -200 ? " " : "",
        )
        .join("");
      if (white || mode === 3) hidden += `${words}\n`;
      else if (words.trim()) shows = true;
    }
  });
  return [shows ? hidden.trim() : "", pictures];
}

async function read(bytes: Uint8Array): Promise<PdfAnswer> {
  let pdf;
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
  const { OPS } = await getResolvedPDFJS();
  const lines: PdfLine[] = [];
  const unseen: string[] = [];
  let pictures = false;
  for (let n = 1; n <= pdf.numPages; n++) {
    const page = await pdf.getPage(n);
    const { items } = await page.getTextContent();
    const own = linesOf(
      items.filter((each) => "str" in each),
      n,
    );
    lines.push(...own);
    // Too small for anyone to read.
    unseen.push(...own.filter((each) => each.size < 3).map((each) => each.words));
    const [hidden, drawn] = await unseenOn(page, OPS);
    if (hidden) unseen.push(hidden);
    pictures ||= drawn;
    page.cleanup();
  }
  return { ok: true, pages: pdf.numPages, lines, unseen, pictures };
}

parentPort?.postMessage(
  await read(workerData as Uint8Array).catch((): PdfAnswer => ({ ok: false, why: "broken" })),
);

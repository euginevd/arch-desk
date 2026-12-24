import { type Brand, type Drawn, logoSize, plainFonts } from "@arch-desk/checks";
import type { Content, Run, TableCell } from "pdfmake";

// Writes a design as a PDF that looks like its Word file. It draws only what's in the Markdown:
// nothing is fetched, and no picture or link in a design is followed.

const INK = "#1B2322";
const INK_2 = "#56615E";
const LINE = "#CCD5D2";
const PAPER = "#F7F9F8";
const TEAL = "#0B6B74";

/** Bold and code, which are the two marks a design uses inside a line. */
const inline = (words: string): Run[] =>
  words
    .split(/(\*\*[^*]+\*\*|`[^`]+`)/)
    .filter(Boolean)
    .map((part) =>
      part.startsWith("**") && part.length > 4
        ? { text: part.slice(2, -2), bold: true }
        : part.startsWith("`") && part.length > 2
          ? { text: part.slice(1, -1), color: TEAL }
          : { text: part },
    );

const cells = (line: string) =>
  line
    .trim()
    .replace(/^\||\|$/g, "")
    .split(/(?<!\\)\|/)
    .map((cell) => cell.trim().replaceAll("\\|", "|"));

const RULED = {
  hLineWidth: () => 0.6,
  vLineWidth: () => 0,
  hLineColor: () => LINE,
  paddingTop: () => 6,
  paddingBottom: () => 6,
  paddingLeft: () => 8,
  paddingRight: () => 8,
};

function table(lines: readonly string[]): Content {
  const [head = [], ...rows] = lines
    .filter((line) => !/^\s*\|?[\s:|-]*-[\s:|-]*\|?\s*$/.test(line))
    .map(cells);
  const wide = Math.max(1, head.length, ...rows.map((row) => row.length));
  const facts = wide === 2 && head.every((words) => !words);
  const across = (row: readonly string[], heading: boolean): TableCell[] =>
    Array.from({ length: wide }, (_, i) => ({
      text: inline(row[i] ?? ""),
      ...((heading || (facts && i === 0)) && { bold: true, fillColor: PAPER }),
    }));
  return {
    table: {
      headerRows: facts ? 0 : 1,
      dontBreakRows: true,
      widths: facts ? ["32%", "*"] : Array.from({ length: wide }, () => "*"),
      body: [...(facts ? [] : [across(head, true)]), ...rows.map((row) => across(row, false))],
    },
    layout: RULED,
    fontSize: 9,
    margin: [0, 4, 0, 12],
  };
}

function content(markdown: string, drawn: Drawn): Content[] {
  const out: Content[] = [];
  const lines = markdown.split(/\r?\n/);
  let words: string[] = [];
  let list: { items: Content[]; numbered: boolean } | null = null;
  const flush = () => {
    if (words.length) out.push({ text: inline(words.join(" ")), margin: [0, 0, 0, 8] });
    if (list) {
      const shape = { margin: [0, 0, 0, 8] as [number, number, number, number], markerColor: TEAL };
      out.push(list.numbered ? { ol: list.items, ...shape } : { ul: list.items, ...shape });
    }
    words = [];
    list = null;
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? "";
    const fence = /^\s{0,3}(```+|~~~+)/.exec(line)?.[1];
    const heading = /^\s{0,3}(#{1,6})\s+(\S.*)$/.exec(line);
    const [, number, item] = /^\s*(?:[-*+]|(\d+)[.)])\s+(\S.*)$/.exec(line) ?? [];
    if (fence) {
      flush();
      const code: string[] = [];
      for (i++; i < lines.length && !lines[i]?.trim().startsWith(fence); i++) {
        code.push(lines[i] ?? "");
      }
      const picture = drawn.get(code.join("\n"));
      if (picture) {
        out.push({
          image: `data:image/png;base64,${Buffer.from(picture.png).toString("base64")}`,
          // As wide as the words at most, and no more than about half a page high.
          fit: [483, 340],
          margin: [0, 4, 0, 12],
        });
        continue;
      }
      out.push({
        table: {
          widths: ["*"],
          body: [[{ text: code.join("\n"), preserveLeadingSpaces: true, fillColor: PAPER }]],
        },
        layout: { ...RULED, hLineWidth: () => 0 },
        fontSize: 8.5,
        margin: [0, 4, 0, 12],
      });
    } else if (heading?.[1] && heading[2]) {
      flush();
      const level = heading[1].length;
      out.push({
        text: heading[2].replace(/[*`]/g, ""),
        font: "Newsreader",
        fontSize: [24, 16, 13][level - 1] ?? 11.5,
        headlineLevel: level,
        margin: [0, level === 1 ? 0 : 12, 0, level === 1 ? 14 : 6],
      });
    } else if (/^\s*\|.*\|\s*$/.test(line)) {
      flush();
      const rows: string[] = [];
      for (; /^\s*\|.*\|\s*$/.test(lines[i] ?? ""); i++) rows.push(lines[i] ?? "");
      i--;
      out.push(table(rows));
    } else if (item) {
      const numbered = number !== undefined;
      if (words.length || (list && list.numbered !== numbered)) flush();
      list ??= { items: [], numbered };
      list.items.push({ text: inline(item), margin: [0, 0, 0, 3] });
    } else if (/^\s*<!--.*-->\s*$/.test(line) || !line.trim()) {
      flush();
    } else {
      if (list) flush();
      words.push(line.trim());
    }
  }
  flush();
  return out;
}

/** Markdown as the bytes of a PDF. `edge` goes at the foot of every page, beside its number. */
export async function pdfFile(
  markdown: string,
  {
    title,
    edge,
    drawn = new Map(),
    brand = { name: "", logo: null },
  }: { title: string; edge: string; drawn?: Drawn; brand?: Brand },
): Promise<Uint8Array<ArrayBuffer>> {
  // Loaded when someone asks for a PDF, because it's large.
  const { default: pdfmake } = await import("pdfmake");
  const { headings, words, bold } = plainFonts();
  const plain = { normal: words, bold, italics: words, bolditalics: bold };
  const serif = { normal: headings, bold: headings, italics: headings, bolditalics: headings };
  pdfmake.setFonts({ Jakarta: plain, Newsreader: serif });
  pdfmake.setUrlAccessPolicy(() => false);
  pdfmake.setLocalAccessPolicy(() => false);
  const made = await pdfmake
    .createPdf({
      info: { title, creator: "arch-desk", producer: "arch-desk" },
      pageSize: "A4",
      pageMargins: [56, 84, 56, 64],
      defaultStyle: { font: "Jakarta", fontSize: 10, lineHeight: 1.35, color: INK },
      header: {
        margin: [56, 30, 56, 0],
        columns: [
          ...(brand.logo
            ? [
                {
                  image: `data:image/png;base64,${Buffer.from(brand.logo.png).toString("base64")}`,
                  width: logoSize(brand.logo).width,
                },
              ]
            : []),
          { text: brand.name, bold: true, margin: [brand.logo ? 8 : 0, 4, 0, 0], width: "auto" },
          { text: title, alignment: "right", color: INK_2, fontSize: 8.5, margin: [0, 5, 0, 0] },
        ],
      },
      footer: (page, pages) => ({
        margin: [56, 20, 56, 0],
        fontSize: 8,
        color: INK_2,
        columns: [
          { text: edge },
          {
            text: `Page ${String(page)} of ${String(pages)}`,
            alignment: "right",
            width: 80,
          },
        ],
      }),
      content: content(markdown, drawn),
      // A heading at the foot of a page goes to the next one, with its words.
      pageBreakBefore: (node, { getFollowingNodesOnPage }) =>
        (node.headlineLevel ?? 0) > 1 && getFollowingNodesOnPage().length === 0,
    })
    .getBuffer();
  return new Uint8Array(made);
}

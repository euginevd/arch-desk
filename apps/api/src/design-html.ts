import type { Drawn } from "@arch-desk/checks";
import { esc } from "./pack.ts";

// A design's Markdown as HTML, to read inside its evidence pack. It draws only what's in the text:
// everything is escaped, nothing is fetched, and a link shows its address and can't be followed.

/** Bold, code and links, which are the marks a design uses inside a line. */
const inline = (words: string): string =>
  words
    .split(/(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^()\s]+\))/)
    .map((part) => {
      if (/^\*\*[^*]+\*\*$/.test(part)) return `<b>${inline(part.slice(2, -2))}</b>`;
      if (/^`[^`]+`$/.test(part)) return `<code>${esc(part.slice(1, -1))}</code>`;
      const [, label, to] = /^\[([^\]]+)\]\(([^()\s]+)\)$/.exec(part) ?? [];
      return label && to ? `${esc(label)} <span class="small">(${esc(to)})</span>` : esc(part);
    })
    .join("");

const cells = (line: string) =>
  line
    .trim()
    .replace(/^\||\|$/g, "")
    .split(/(?<!\\)\|/)
    .map((cell) => cell.trim().replaceAll("\\|", "|"));

function table(lines: readonly string[]): string {
  const [head = [], ...rows] = lines
    .filter((line) => !/^\s*\|?[\s:|-]*-[\s:|-]*\|?\s*$/.test(line))
    .map(cells);
  const across = (row: readonly string[], as: "th" | "td") =>
    `<tr>${row.map((words) => `<${as}>${inline(words)}</${as}>`).join("")}</tr>`;
  const headed = head.some(Boolean) ? `<thead>${across(head, "th")}</thead>` : "";
  return `<table>${headed}<tbody>${rows.map((row) => across(row, "td")).join("")}</tbody></table>`;
}

/** `drawn` holds a picture for each diagram's code. One without a picture keeps its words. */
export function designHtml(markdown: string, drawn: Drawn): string {
  const out: string[] = [];
  const lines = markdown.split(/\r?\n/);
  let words: string[] = [];
  let list: { items: string[]; as: "ol" | "ul" } | null = null;
  const flush = () => {
    if (words.length) out.push(`<p>${inline(words.join(" "))}</p>`);
    if (list) {
      const items = list.items.map((each) => `<li>${inline(each)}</li>`).join("");
      out.push(`<${list.as}>${items}</${list.as}>`);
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
      out.push(
        picture
          ? `<img class="diagram" alt="The design's diagram, drawn from its text" src="${pngUrl(picture.png)}">`
          : `<pre>${esc(code.join("\n"))}</pre>`,
      );
    } else if (heading?.[1] && heading[2]) {
      flush();
      // Under the pack's own headings, whatever level the design gave it.
      const level = String(Math.min(6, heading[1].length + 2));
      out.push(`<h${level}>${esc(heading[2].replace(/[*`]/g, ""))}</h${level}>`);
    } else if (/^\s*\|.*\|\s*$/.test(line)) {
      flush();
      const rows: string[] = [];
      for (; /^\s*\|.*\|\s*$/.test(lines[i] ?? ""); i++) rows.push(lines[i] ?? "");
      i--;
      out.push(table(rows));
    } else if (item) {
      const as = number === undefined ? "ul" : "ol";
      if (words.length || (list && list.as !== as)) flush();
      list ??= { items: [], as };
      list.items.push(item);
    } else if (/^\s*<!--.*-->\s*$/.test(line) || !line.trim()) {
      flush();
    } else {
      if (list) flush();
      words.push(line.trim());
    }
  }
  flush();
  return out.join("\n");
}

/** A picture held inside the file, so the file is whole by itself. */
export const pngUrl = (png: Uint8Array) =>
  `data:image/png;base64,${Buffer.from(png).toString("base64")}`;

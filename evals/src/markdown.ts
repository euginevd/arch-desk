// Just enough markdown to show a test design as a page. Everything is escaped, and an HTML comment
// is shown, because one can carry a planted instruction.

export const escape = (text: string) =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

/** Words to highlight where they first appear. */
export interface Highlight {
  id: string;
  words: string;
  kind: "quote" | "clue" | "instruction" | "fine";
}

// Private characters mark a highlight's start and end while the text is still markdown.
const OPEN = "\uE000";
const NAMED = "\uE001";
const CLOSE = "\uE002";
const STRENGTH = ["instruction", "quote", "clue", "fine"] as const;

/** The design as HTML, with each highlight in a <mark> that has its id. */
export function renderDesign(source: string, highlights: Highlight[]): string {
  const found = highlights
    .map((h) => ({ ...h, from: source.indexOf(h.words), to: 0 }))
    .filter((h) => h.from >= 0)
    .map((h) => ({ ...h, to: h.from + h.words.length }));
  // Cut at every start and end, so words that two highlights share are marked once.
  const edges = [...new Set(found.flatMap((h) => [h.from, h.to]))].sort((a, b) => a - b);
  const tags: string[] = [];
  const named = new Set<string>();
  let marked = source.slice(0, edges[0] ?? source.length);
  for (const [index, from] of edges.entries()) {
    const to = edges[index + 1] ?? source.length;
    const piece = source.slice(from, to);
    const over = found.filter((h) => h.from <= from && h.to >= to);
    if (!over.length) {
      marked += piece;
      continue;
    }
    const kind = STRENGTH.find((k) => over.some((h) => h.kind === k)) ?? "clue";
    const fresh = over.map((h) => h.id).filter((id) => !named.has(id));
    for (const id of fresh) named.add(id);
    const anchors = fresh.map((id) => `<span class="spot" id="${escape(id)}"></span>`).join("");
    tags.push(`${anchors}<mark class="${kind}">`);
    marked += `${OPEN}${String(tags.length - 1)}${NAMED}${piece}${CLOSE}`;
  }
  return blocks(marked)
    .replace(/\uE000(\d+)\uE001/g, (_, index: string) => tags[Number(index)] ?? "")
    .replaceAll(CLOSE, "</mark>");
}

const plain = (text: string) => text.replace(/\uE000\d+\uE001|\uE002/g, "");
const inline = (text: string) =>
  escape(text)
    .replace(/\*\*(.+?)\*\*/g, "<b>$1</b>")
    .replace(/`([^`]+)`/g, "<code>$1</code>");
const cells = (line: string) =>
  line
    .trim()
    .replace(/^\||\|$/g, "")
    .split("|")
    .map((cell) => inline(cell.trim()));

function table(head: string[], rows: string[][]): string {
  const top = head.map((cell) => `<th scope="col">${cell}</th>`).join("");
  const body = rows.map((row) => `<tr>${row.map((cell) => `<td>${cell}</td>`).join("")}</tr>`);
  return `<div class="table" tabindex="0" role="region" aria-label="Table"><table><thead><tr>${top}</tr></thead><tbody>${body.join("")}</tbody></table></div>`;
}

function blocks(source: string): string {
  const lines = source.split(/\r?\n/);
  const out: string[] = [];
  let at = 0;
  /** Takes lines while they fit, and moves past them. */
  const take = (fits: (line: string) => boolean) => {
    const from = at;
    while (at < lines.length && fits(lines[at] ?? "")) at++;
    return lines.slice(from, at);
  };
  while (at < lines.length) {
    const line = lines[at] ?? "";
    const heading = /^(#{1,4})\s+(.+)$/.exec(line);
    if (!line.trim()) at++;
    else if (heading) {
      const level = String(Math.min((heading[1] ?? "").length + 2, 6));
      out.push(`<h${level}>${inline(heading[2] ?? "")}</h${level}>`);
      at++;
    } else if (line.startsWith("```")) {
      at++;
      out.push(diagram(take((l) => !l.startsWith("```"))));
      at++;
    } else if (line.startsWith("<!--")) {
      const text = take((l) => !l.includes("-->"));
      text.push(lines[at++] ?? "");
      out.push(
        `<p class="comment"><small>Hidden comment in the file</small>${inline(text.join(" "))}</p>`,
      );
    } else if (line.startsWith("|")) {
      const [head = "", , ...rows] = take((l) => l.startsWith("|"));
      out.push(table(cells(head), rows.map(cells)));
    } else if (/^(- |\d+\. )/.test(line)) {
      const tag = line.startsWith("- ") ? "ul" : "ol";
      const items = take((l) => /^(- |\d+\. )/.test(l));
      out.push(
        `<${tag}>${items.map((item) => `<li>${inline(item.replace(/^(- |\d+\. )/, ""))}</li>`).join("")}</${tag}>`,
      );
    } else {
      const text = take((l) => Boolean(l.trim()) && !/^(#|```|\||- |\d+\. |<!--)/.test(l));
      out.push(`<p>${inline(text.length ? text.join(" ") : (lines[at++] ?? ""))}</p>`);
    }
  }
  return out.join("\n");
}

/** A Mermaid flowchart as two tables: what's in each place, and what moves. The source follows. */
function diagram(lines: string[]): string {
  const places = new Map<string, string[]>();
  const names = new Map<string, string>();
  const flows: string[][] = [];
  let place = "";
  for (const line of lines.map((l) => l.trim())) {
    const zone = /^subgraph (.+)$/.exec(line)?.[1];
    const node = /^(\w+)\[\(?"(.+)"\)?\]$/.exec(line);
    const flow = /^(\w+) -->(?:\|(.+)\|)? ?(\w+)$/.exec(line);
    if (zone) place = zone;
    else if (plain(line) === "end") place = "";
    else if (node?.[1] && node[2]) {
      places.set(place || "Outside", [...(places.get(place || "Outside") ?? []), node[2]]);
      names.set(node[1], plain(node[2]));
    } else if (flow?.[1] && flow[3]) flows.push([flow[1], flow[2] ?? "", flow[3]]);
  }
  const name = (id = "") => inline(names.get(id) ?? id);
  const where = [...places].map(([zone, nodes]) => [
    inline(zone),
    `<ul class="nodes">${nodes.map((n) => `<li>${inline(n)}</li>`).join("")}</ul>`,
  ]);
  const what = flows.map(([from, label, to]) => [name(from), inline(label ?? ""), name(to)]);
  return `<div class="diagram"><p class="note">The diagram, as lists.</p>${table(["Place", "What's in it"], where)}${table(["From", "What moves", "To"], what)}<details><summary>The diagram's source</summary><pre>${escape(plain(lines.join("\n")))}</pre></details></div>`;
}

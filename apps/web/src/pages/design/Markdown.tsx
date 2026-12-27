import { flowchart } from "@arch-desk/diagrams";
import { Fragment, memo, type ReactNode } from "react";
import { Flowchart } from "./Flowchart";

/*
 * Someone else's Markdown, shown safely. React writes every word as text, so HTML shows as the
 * characters it is, and nothing is hidden from the person reading. A link or a picture shows its
 * address, and is never followed or loaded. A line break in a table is the one tag that's read. It
 * covers what designs use: headings, paragraphs, lists, tables, quotes and code. A Mermaid diagram stays as its code, unless the page asks for it drawn.
 */

type Block =
  | { is: "text" | "quote" | "heading"; text: string }
  | { is: "code"; text: string; language: string }
  | { is: "list"; items: Item[] }
  | { is: "table"; head: string[]; rows: string[][] }
  | { is: "rule" };

interface Item {
  text: string;
  depth: number;
  /** Its own number, or null for a dot. */
  number: number | null;
}

const FENCE = /^ {0,3}(`{3,}|~{3,})(.*)$/;
const ITEM = /^(\s*)(?:[-*+]|(\d{1,9})[.)])\s+(\S.*)$/;
/** Under a page's own headings, so every level looks the same. */
const HEADING = /^ {0,3}#{1,6}\s+(\S.*?)\s*#*$/;
const BREAK = /<br\s*\/?>/i;
const RULE = /^ {0,3}(?:-{3,}|\*{3,}|_{3,})\s*$/;
const DIVIDER = /^[\s|:-]+$/;

const cells = (line: string) =>
  line
    .trim()
    .replace(/^\||\|$/g, "")
    .split("|")
    .map((cell) => cell.trim());
const isTable = (line: string, next: string | undefined) =>
  line.includes("|") &&
  next !== undefined &&
  next.includes("-") &&
  next.includes("|") &&
  DIVIDER.test(next);

export function blocks(source: string): Block[] {
  const lines = source.split(/\r?\n/);
  const found: Block[] = [];
  let i = 0;
  const lineAt = (at: number) => lines[at] ?? "";
  while (i < lines.length) {
    const line = lineAt(i);
    if (!line.trim()) {
      i++;
      continue;
    }
    const fence = FENCE.exec(line);
    if (fence?.[1]) {
      const mark = fence[1];
      const inside: string[] = [];
      i++;
      while (i < lines.length && !lineAt(i).trim().startsWith(mark)) inside.push(lineAt(i++));
      i++;
      found.push({ is: "code", text: inside.join("\n"), language: (fence[2] ?? "").trim() });
      continue;
    }
    const heading = HEADING.exec(line);
    if (heading?.[1]) {
      found.push({ is: "heading", text: heading[1] });
      i++;
      continue;
    }
    if (RULE.test(line)) {
      found.push({ is: "rule" });
      i++;
      continue;
    }
    if (isTable(line, lines[i + 1])) {
      const head = cells(line);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && lineAt(i).includes("|")) rows.push(cells(lineAt(i++)));
      found.push({ is: "table", head, rows });
      continue;
    }
    if (/^ {0,3}>/.test(line)) {
      const inside: string[] = [];
      while (i < lines.length && /^ {0,3}>/.test(lineAt(i))) {
        inside.push(lineAt(i++).replace(/^ {0,3}> ?/, ""));
      }
      found.push({ is: "quote", text: inside.join("\n") });
      continue;
    }
    if (ITEM.test(line)) {
      const items: Item[] = [];
      while (i < lines.length && lineAt(i).trim()) {
        const next = ITEM.exec(lineAt(i));
        const last = items.at(-1);
        if (next) {
          const spaces = (next[1] ?? "").replaceAll("\t", "    ").length;
          items.push({
            text: next[3] ?? "",
            depth: Math.min(3, Math.floor(spaces / 2)),
            number: next[2] === undefined ? null : Number(next[2]),
          });
        } else if (last) {
          last.text += `\n${lineAt(i).trim()}`;
        }
        i++;
      }
      found.push({ is: "list", items });
      continue;
    }
    const inside: string[] = [];
    while (
      i < lines.length &&
      lineAt(i).trim() &&
      !(
        inside.length &&
        (HEADING.test(lineAt(i)) ||
          FENCE.test(lineAt(i)) ||
          ITEM.test(lineAt(i)) ||
          isTable(lineAt(i), lines[i + 1]))
      )
    ) {
      inside.push(lineAt(i++));
    }
    found.push({ is: "text", text: inside.join("\n") });
  }
  return found;
}

// One small mark at a time. Each piece stops at its own closing mark, and has a length limit, so a
// strange design can't make this slow.
const INLINE =
  /`([^`\n]{1,500})`|\*\*([^*\n]{1,500})\*\*|\*(?!\s)([^*\n]{1,500})\*|(!?)\[([^\][\n]{0,300})\]\(([^()\s]{1,1000})[^()\n]{0,300}\)/g;

export function inline(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  let from = 0;
  for (const found of text.matchAll(INLINE)) {
    const [all, code, bold, leaning, picture, words, address] = found;
    if (found.index > from) out.push(text.slice(from, found.index));
    from = found.index + all.length;
    const key = found.index;
    if (code !== undefined) out.push(<code key={key}>{code}</code>);
    else if (bold !== undefined) out.push(<strong key={key}>{bold}</strong>);
    else if (leaning !== undefined) out.push(<em key={key}>{leaning}</em>);
    else {
      out.push(
        <span key={key}>
          {picture ? `Picture, not loaded: ${words ?? ""}` : words}{" "}
          <span className="md-address">({address})</span>
        </span>,
      );
    }
  }
  if (from < text.length) out.push(text.slice(from));
  return out;
}

/** Only what copying changes is forgiven, as the server does when it looks for a quote. */
const plain = (text: string) =>
  text
    .normalize("NFKC")
    .replace(/[\u2018\u2019\u201b]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2010-\u2015]/g, "-")
    .replace(/[*_`|]/g, "")
    .replace(/\s+/g, " ")
    .trim();

/** Whether this piece holds the quoted words, or is a piece of them. */
function holds(text: string, quote: string | null): boolean {
  if (!quote) return false;
  const [own, words] = [plain(text), plain(quote).replace(/^"+|"+$/g, "")];
  return words.length > 0 && (own.includes(words) || (own.length >= 12 && words.includes(own)));
}

interface MarkdownProps {
  text: string;
  /** Words to mark: what an open finding quotes. */
  quote?: string | null;
  /** Draws a Mermaid flowchart that's simple enough. */
  drawn?: boolean;
}

export const Markdown = memo(function Markdown({ text, quote = null, drawn }: MarkdownProps) {
  const marked = (words: string) => (holds(words, quote) ? "md-quoted" : undefined);
  return (
    <div className="md">
      {blocks(text).map((block, at) => {
        switch (block.is) {
          case "rule":
            return <hr key={at} />;
          case "code": {
            const chart =
              drawn && block.language.toLowerCase() === "mermaid" ? flowchart(block.text) : null;
            // A finding can quote the code, and its words have to be there to be marked.
            return chart && !holds(block.text, quote) ? (
              <Flowchart key={at} chart={chart} />
            ) : (
              <figure
                key={at}
                className={`md-code ${marked(block.text) ?? ""}`}
                data-diagram={block.language.toLowerCase() === "mermaid" || undefined}
              >
                {block.language && (
                  <figcaption>
                    {block.language.toLowerCase() === "mermaid"
                      ? "Mermaid diagram, as code"
                      : block.language}
                  </figcaption>
                )}
                {/* It scrolls sideways, so a keyboard has to be able to reach it. */}
                {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex */}
                <pre tabIndex={0}>{block.text}</pre>
              </figure>
            );
          }
          case "heading":
            return (
              <h4 key={at} className={marked(block.text)}>
                {inline(block.text)}
              </h4>
            );
          case "quote":
            return (
              <blockquote key={at} className={marked(block.text)}>
                {inline(block.text)}
              </blockquote>
            );
          case "list": {
            const Tag = block.items[0]?.number === null ? "ul" : "ol";
            return (
              <Tag key={at}>
                {block.items.map((item, n) => (
                  <li
                    key={n}
                    value={item.number ?? undefined}
                    className={`md-in-${String(item.depth)} ${item.number === null ? "md-dot" : ""} ${marked(item.text) ?? ""}`}
                  >
                    {inline(item.text)}
                  </li>
                ))}
              </Tag>
            );
          }
          case "table":
            return (
              // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
              <div key={at} className="md-table" tabIndex={0} role="group" aria-label="Table">
                <table>
                  <thead>
                    <tr>
                      {block.head.map((cell, n) => (
                        <th key={n} scope="col">
                          {inline(cell)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {block.rows.map((row, n) => (
                      <tr key={n} className={marked(row.join(" | "))}>
                        {row.map((cell, m) => (
                          <td key={m}>
                            {cell.split(BREAK).map((line, k) => (
                              <Fragment key={k}>
                                {k > 0 && <br />}
                                {inline(line)}
                              </Fragment>
                            ))}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          case "text":
            return (
              <p key={at} className={marked(block.text)}>
                {inline(block.text)}
              </p>
            );
        }
      })}
    </div>
  );
});

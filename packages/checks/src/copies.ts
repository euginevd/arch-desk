import { designFacts } from "./templates.ts";

// Copies of a design that leave arch-desk. Each says which design and version it is, in the table
// under its title, so a person can tell and Desk can tell when an edited one comes back. What it
// says is only ever a hint: whoever uses it checks that the person may change that design.

/** The rows a copy has and the design itself doesn't. */
const OWN = ["Reference", "Status", "Approved by", "Conditions", "This copy"];

export interface CopyFacts {
  design: string;
  name: string;
  version: number;
  status: string;
  approvedBy: string | null;
  conditions: readonly string[];
}

const ROW = /^\s*\|\s*([^|]*?)\s*\|\s*((?:\\\||[^|])*?)\s*\|\s*$/;
const isBlank = (line: string | undefined) => /^\s*\|\s*\|\s*\|\s*$/.test(line ?? "");

/** Where the table under the title is, in lines, and what it says. */
function titleTable(lines: readonly string[]) {
  const end = lines.findIndex((line) => /^\s{0,3}##\s/.test(line));
  const from = lines.findIndex((line, i) => (end < 0 || i < end) && isBlank(line));
  if (from < 0) return null;
  let to = from + 2;
  const rows: [string, string][] = [];
  for (; ROW.test(lines[to] ?? ""); to++) {
    const [, label = "", value = ""] = ROW.exec(lines[to] ?? "") ?? [];
    rows.push([label, value]);
  }
  return { from, to, rows };
}

/** The design as a copy, which says what it is and where the real one lives. */
export function copyOf(text: string, facts: CopyFacts): string {
  const titled = /^\s{0,3}#\s/m.test(text) ? text : `# ${facts.name}\n\n${text}`;
  const lines = titled.split(/\r?\n/);
  const table = titleTable(lines);
  const kept = (table?.rows ?? []).filter(([label]) => ![...OWN, "Version"].includes(label));
  const rows = designFacts([
    ["Reference", `${facts.design}, version ${String(facts.version)}`],
    ["Version", String(facts.version)],
    ["Status", facts.status],
    ...(facts.approvedBy ? [["Approved by", facts.approvedBy] as const] : []),
    ...(facts.conditions.length ? [["Conditions", facts.conditions.join(" ")] as const] : []),
    ...kept,
    ["This copy", "Uncontrolled. The approved version is the one in arch-desk."],
  ]);
  if (table) lines.splice(table.from, table.to - table.from, rows);
  else {
    const title = lines.findIndex((line) => /^\s{0,3}#\s/.test(line));
    lines.splice(title + 1, 0, "", rows, "");
  }
  return `${lines.join("\n").trim()}\n`;
}

/** The design and version a file says it's a copy of. */
export function referenceIn(text: string): { design: string; version: number } | null {
  // Looser than it's written, because Word and PDF give the row back in their own way.
  const [, design = "", version] =
    /\bReference[\s|*:]+(D-\d{4,10}),?\s+version\s+(\d{1,6})\b/.exec(text.slice(0, 20_000)) ?? [];
  return version ? { design, version: Number(version) } : null;
}

/** The text without the rows only a copy has. */
export function withoutCopyFacts(text: string): string {
  const lines = text.split(/\r?\n/);
  const table = titleTable(lines);
  if (!table) return text;
  const kept = table.rows.filter(([label]) => !OWN.includes(label));
  lines.splice(table.from, table.to - table.from, ...(kept.length ? [designFacts(kept)] : []));
  return lines.join("\n");
}

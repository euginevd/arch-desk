import { type Rule, RuleSchema } from "@arch-desk/schemas";

// Reads one rule file (docs/architecture.md 5.1). Pure: text in, a rule or a list of problems out.
// The text belongs to an organisation, so it's data. Nothing in it is run or followed.

export type ParsedRule = { ok: true; rule: Rule } | { ok: false; problems: string[] };

const TOP = ["id", "name", "owner", "type", "strength"] as const;
type Top = (typeof TOP)[number];

/** The lines after the rule, by the word each one starts with. */
const LABELS = {
  Why: "why",
  "For a project": "forProject",
  Passes: "passes",
  Fails: "fails",
} as const;
type Label = keyof typeof LABELS;
const LABEL = /^(Why|For a project|Passes|Fails):(.*)$/;

const HINT: Record<Top, string> = {
  id: "Give one like STD-001.",
  name: "Say the rule in a few words.",
  owner: "Name the role that owns it.",
  type: "Give principle, standard or pattern.",
  strength: "Give must or should.",
};

/** A value from a file, short enough to show in a message. */
const show = (value: string) => `"${value.length > 60 ? `${value.slice(0, 60)}...` : value}"`;

/** A front matter value without its comment or its quotes. As in YAML, a comment needs a space before it. */
function plain(raw: string): string {
  const quoted = /^\s*(["'])(.*?)\1\s*(?:#.*)?$/.exec(raw);
  return (quoted?.[2] ?? raw.replace(/(^|\s)#.*$/, "")).trim();
}

/** Reads one file. `path` is where it is in the rules repo, such as standards/std-001-name.md. */
export function parseRule(path: string, source: string): ParsedRule {
  const problems: string[] = [];
  const say = (problem: string) => problems.push(`${path}: ${problem}`);
  const failed = (): ParsedRule => ({ ok: false, problems });

  // The database can't store a null character, and the other one means the bytes weren't UTF-8.
  if (/[\0\uFFFD]/.test(source)) {
    say("This isn't plain UTF-8 text.");
    return failed();
  }

  const lines = source
    .replace(/^\uFEFF/, "")
    .split(/\r\n|\n|\r/)
    .map((line) => line.trimEnd());
  const end = lines.indexOf("---", 1);
  if (lines[0] !== "---" || end === -1) {
    say("The top part is missing. Start the file with it, between two lines of ---.");
    return failed();
  }

  const top = new Map<string, string>();
  for (const line of lines.slice(1, end)) {
    if (!line.trim() || line.trimStart().startsWith("#")) continue;
    const pair = /^([A-Za-z][\w-]*):(?:\s(.*))?$/.exec(line);
    if (!pair?.[1]) {
      say(`The top part has a line that isn't "name: value": ${show(line)}.`);
      continue;
    }
    if (top.has(pair[1])) say(`The top part gives ${pair[1]} twice.`);
    top.set(pair[1], plain(pair[2] ?? ""));
  }
  for (const key of TOP) if (!top.get(key)) say(`The ${key} is missing. ${HINT[key]}`);

  const text: string[] = [];
  const parts = new Map<Label, string[]>();
  let current: string[] | null = null;
  let gap = false;
  for (const line of lines.slice(end + 1)) {
    const label = LABEL.exec(line);
    if (label) {
      const name = label[1] as Label;
      if (parts.has(name)) say(`There's more than one "${name}:" line.`);
      current = [(label[2] ?? "").trim()];
      parts.set(name, current);
    } else if (!current) {
      text.push(line);
    } else if (line && gap) {
      // Refused, not dropped: a rule must never lose words without anyone noticing.
      say(
        `There's text after the "Why:", "Passes:" and "Fails:" lines: ${show(line)}. Move it up.`,
      );
      break;
    } else if (line) {
      current.push(line.trim());
    }
    gap = !line;
  }
  const body = text.join("\n").trim();
  if (!body) say("The rule itself is missing. Write it under the top part.");
  const part = (name: Label) => parts.get(name)?.join(" ").trim() ?? "";
  for (const name of ["Why", "Passes", "Fails"] as const) {
    if (!part(name)) say(`The "${name}:" line is missing or empty.`);
  }
  if (parts.has("For a project") && !part("For a project")) {
    say('The "For a project:" line is empty.');
  }

  const checked = RuleSchema.safeParse({
    ...Object.fromEntries(TOP.map((key) => [key, top.get(key) ?? ""])),
    text: body,
    why: part("Why"),
    passes: part("Passes"),
    fails: part("Fails"),
    forProject: part("For a project") || null,
    path,
  });
  if (!checked.success) {
    for (const issue of checked.error.issues) {
      const field = String(issue.path[0]);
      const value = (TOP as readonly string[]).includes(field) ? top.get(field) : undefined;
      if (issue.code === "too_big") {
        const label = Object.entries(LABELS).find(([, key]) => key === field)?.[0];
        const what = label ? `"${label}:" line` : field === "text" ? "rule" : field;
        say(`The ${what} is too long. Keep it to ${String(issue.maximum)} characters.`);
      } else if (value) {
        // A missing part has been said already, so only a wrong one is left.
        say(`The ${field} ${show(value)} isn't right. ${HINT[field as Top]}`);
      }
    }
  }
  return checked.success && problems.length === 0 ? { ok: true, rule: checked.data } : failed();
}

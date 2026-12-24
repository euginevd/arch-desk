import { RULE_FOLDERS, RULE_TYPES, type Rule } from "@arch-desk/schemas";
import { parseRule } from "./parse.ts";

// Loads a whole set of rules through a small reader, so a Git repo and a folder on disk are read
// and checked the same way.

/** One thing in a folder. Only a plain file can be a rule. */
export interface RulesEntry {
  name: string;
  type: "file" | "folder" | "link" | "other";
  /** In bytes, when the reader knows it. A file that's too big is never read. */
  size?: number;
}

/** Read only. Paths are relative to the top of the rules, with forward slashes. */
export interface RulesReader {
  /** What's in a folder. "missing" when it isn't there, "not-a-folder" when it's something else. */
  list(folder: string): Promise<RulesEntry[] | "missing" | "not-a-folder">;
  read(path: string): Promise<string>;
}

export interface LoadedRules {
  /** Every rule that could be read, in id order. */
  rules: Rule[];
  /** Plain sentences, each naming its file. A set with any of these can't be published. */
  problems: string[];
}

export const RULES_LIMITS = {
  /** Files in the three folders together. */
  files: 500,
  /** One file, in bytes. A rule is a few short lines. */
  fileBytes: 50_000,
  /** Problems listed. After that, a count. */
  problems: 100,
} as const;

/** Files that keep an empty folder in Git, or that a computer adds by itself. */
const NOT_RULES = new Set([".gitkeep", ".DS_Store"]);
/** Files read at once. */
const AT_ONCE = 8;

const byId = (a: Rule, b: Rule) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** Checks the rules against each other: each type is in its own folder, and each id is used once. */
export function checkRuleSet(rules: Rule[]): string[] {
  const problems: string[] = [];
  const first = new Map<string, string>();
  for (const rule of rules) {
    const folder = RULE_FOLDERS[rule.type];
    if (!rule.path.startsWith(`${folder}/`)) {
      problems.push(`${rule.path}: The type is ${rule.type}, so the file belongs in ${folder}/.`);
    }
    const used = first.get(rule.id);
    if (used) problems.push(`${rule.path}: The id ${rule.id} is already used by ${used}.`);
    else first.set(rule.id, rule.path);
  }
  return problems;
}

/** The .md files in one folder, in name order. Anything else there is a problem. */
export async function filesIn(
  reader: RulesReader,
  folder: string,
  kind: string,
  problems: string[],
  skip?: RegExp,
): Promise<string[]> {
  const entries = await reader.list(folder);
  if (entries === "missing") return [];
  if (entries === "not-a-folder") {
    problems.push(`${folder}: This has to be a folder of ${kind} files.`);
    return [];
  }
  const paths: string[] = [];
  for (const entry of [...entries].sort((a, b) => (a.name < b.name ? -1 : 1))) {
    const path = `${folder}/${entry.name}`;
    if (NOT_RULES.has(entry.name) || skip?.test(entry.name)) continue;
    if (entry.type === "folder") {
      problems.push(`${path}: This is a folder. Keep each ${kind} file directly in ${folder}/.`);
    } else if (entry.type !== "file") {
      problems.push(`${path}: This is a link or a special file. Use a plain file.`);
    } else if (!entry.name.endsWith(".md")) {
      problems.push(
        `${path}: This isn't a ${kind} file. Only .md ${kind} files belong in ${folder}/.`,
      );
    } else if ((entry.size ?? 0) > RULES_LIMITS.fileBytes) {
      problems.push(tooBig(path));
    } else {
      paths.push(path);
    }
  }
  return paths;
}

/** Reads the files a few at a time, and hands each one over in order. */
export async function readEach(
  reader: RulesReader,
  paths: readonly string[],
  problems: string[],
  take: (path: string, text: string) => void,
): Promise<void> {
  for (let at = 0; at < paths.length; at += AT_ONCE) {
    const batch = paths.slice(at, at + AT_ONCE);
    const texts = await Promise.all(batch.map((path) => reader.read(path)));
    for (const [index, path] of batch.entries()) {
      const text = texts[index] ?? "";
      // Checked again here, because not every reader gives a size.
      if (Buffer.byteLength(text) > RULES_LIMITS.fileBytes) problems.push(tooBig(path));
      else take(path, text);
    }
  }
}

/**
 * Reads and checks every rule. A problem with a file goes in `problems`. A reader that fails, such
 * as a network error, throws instead: that says nothing about the rules.
 */
export async function loadRulesFrom(reader: RulesReader): Promise<LoadedRules> {
  const problems: string[] = [];
  const paths: string[] = [];
  for (const folder of RULE_TYPES.map((type) => RULE_FOLDERS[type])) {
    paths.push(...(await filesIn(reader, folder, "rule", problems)));
  }

  if (paths.length > RULES_LIMITS.files) {
    problems.push(
      `There are ${String(paths.length)} rule files, and the most is ${String(RULES_LIMITS.files)}. None were read.`,
    );
    return { rules: [], problems: capped(problems) };
  }
  if (!paths.length && !problems.length) {
    problems.push("There are no rule files in principles/, standards/ or patterns/.");
  }

  const rules: Rule[] = [];
  await readEach(reader, paths, problems, (path, text) => {
    const parsed = parseRule(path, text);
    if (parsed.ok) rules.push(parsed.rule);
    else problems.push(...parsed.problems);
  });
  problems.push(...checkRuleSet(rules));
  return { rules: rules.sort(byId), problems: capped(problems) };
}

const tooBig = (path: string) =>
  `${path}: The file is too big. Keep it under ${String(RULES_LIMITS.fileBytes / 1000)} KB.`;

export function capped(problems: string[]): string[] {
  const extra = problems.length - RULES_LIMITS.problems;
  return extra > 0
    ? [...problems.slice(0, RULES_LIMITS.problems), `And ${String(extra)} more.`]
    : problems;
}

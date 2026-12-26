import { LIFECYCLES, type System, SystemSchema } from "@arch-desk/schemas";
import { readTop, show } from "./front-matter.ts";
import { capped, filesIn, readEach, RULES_LIMITS, type RulesReader } from "./load.ts";

// The list of systems, from the systems/ folder beside the rules. It's read from the same commit,
// so one version covers both. A blank isn't a mistake: it's kept, and shown as a gap.

export const SYSTEMS_FOLDER = "systems";
/** The folder's own page, for people to read. It isn't a system. */
const README = /^readme\.md$/i;

export type ParsedSystem = { ok: true; system: System } | { ok: false; problems: string[] };

export interface LoadedSystems {
  /** Every system that could be read, in code order. */
  systems: System[];
  /** Plain sentences, each naming its file. A file with one of these isn't in the list. */
  problems: string[];
}

/** Each line of the top part, and the field it fills. */
const LINES = {
  code: "code",
  name: "name",
  company: "company",
  owner: "owner",
  lifecycle: "lifecycle",
  "runs-on": "runsOn",
  "data-class": "dataClass",
  "recovery-tier": "recoveryTier",
  "yearly-cost": "yearlyCost",
  "end-of-life": "endOfLife",
  planned: "planned",
  live: "live",
  "phase-out": "phaseOut",
  plan: "plan",
  design: "design",
} as const satisfies Record<string, keyof System>;

const DAY = "Give a day, like 2027-06-30. Leave it blank if nobody knows.";
const HINT: Partial<Record<string, string>> = {
  lifecycle: `Give one of: ${LIFECYCLES.join(", ")}.`,
  "yearly-cost": "Give dollars a year, like 120000. Leave it blank if nobody knows.",
  "end-of-life": DAY,
  planned: DAY,
  live: DAY,
  "phase-out": DAY,
  plan: "Give one of: keep, improve, replace, retire.",
  code: "Use up to 60 letters, numbers and dashes, starting with a letter.",
  design: "Name the design by its id, like D-0004.",
};

/** Dollars a year. Not a number means it can't be read, which is never the same as a blank. */
function dollars(text: string): number {
  const found = /^\$?\s*(\d{1,3}(?:,\d{3})+|\d+)(\.\d{1,2})?$/.exec(text);
  return found ? Number(`${(found[1] ?? "").replaceAll(",", "")}${found[2] ?? ""}`) : Number.NaN;
}

/** Reads one file, such as systems/claims.md. */
export function parseSystem(path: string, source: string): ParsedSystem {
  const problems: string[] = [];
  const say = (problem: string) => problems.push(`${path}: ${problem}`);
  const read = readTop(source, say);
  if (!read) return { ok: false, problems };

  const value = (line: string) => read.top.get(line) || null;
  if (!value("name")) say("The name is missing. Every system needs one.");
  const cost = value("yearly-cost");
  const checked = SystemSchema.safeParse({
    ...Object.fromEntries(Object.entries(LINES).map(([line, field]) => [field, value(line)])),
    // With no code yet, the file's own name tells it apart.
    code: value("code") ?? path.replace(/^.*\//, "").replace(/\.md$/, ""),
    lifecycle: value("lifecycle")?.toLowerCase() ?? null,
    plan: value("plan")?.toLowerCase() ?? null,
    yearlyCost: cost === null ? null : dollars(cost),
    about: read.rest.join("\n").trim() || null,
    path,
  });
  if (!checked.success) {
    for (const issue of checked.error.issues) {
      const field = String(issue.path[0]);
      const line = Object.entries(LINES).find(([, to]) => to === field)?.[0];
      if (issue.code === "too_big" && issue.origin === "string") {
        say(
          `The ${line ?? "description"} is too long. Keep it to ${String(issue.maximum)} characters.`,
        );
      } else if (field === "code" && !value("code")) {
        say(`The file's name can't stand in for a code. ${HINT.code ?? ""}`);
      } else if (line && value(line)) {
        say(`The ${line} ${show(value(line) ?? "")} isn't right. ${HINT[line] ?? ""}`.trim());
      }
    }
  }
  return checked.success && !problems.length
    ? { ok: true, system: checked.data }
    : { ok: false, problems };
}

/**
 * Reads and checks every system. With no systems/ folder the list is empty and nothing is wrong. A
 * reader that fails throws, as it does for the rules.
 */
export async function loadSystemsFrom(reader: RulesReader): Promise<LoadedSystems> {
  const problems: string[] = [];
  const paths = await filesIn(reader, SYSTEMS_FOLDER, "system", problems, README);
  if (paths.length > RULES_LIMITS.files) {
    problems.push(
      `There are ${String(paths.length)} system files, and the most is ${String(RULES_LIMITS.files)}. None were read.`,
    );
    return { systems: [], problems: capped(problems) };
  }
  const byCode = new Map<string, System>();
  await readEach(reader, paths, problems, (path, text) => {
    const parsed = parseSystem(path, text);
    if (!parsed.ok) {
      problems.push(...parsed.problems);
      return;
    }
    // CLM and clm would be one system to a person, so they're one here.
    const key = parsed.system.code.toUpperCase();
    const used = byCode.get(key)?.path;
    if (used) problems.push(`${path}: The code ${parsed.system.code} is already used by ${used}.`);
    else byCode.set(key, parsed.system);
  });
  const systems = [...byCode.values()].sort((a, b) => (a.code < b.code ? -1 : 1));
  return { systems, problems: capped(problems) };
}

// The made-up lists of systems the planners are scored on (docs/planners.md): what each one holds,
// and what's planted in it. Each folder is laid out as a rules repo is, so the app's own loader
// reads it. No agent ever sees expected.json.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { quoteIsIn } from "@arch-desk/checks";
import { folderReader, loadSystemsFrom } from "@arch-desk/engine";
import { entry, gapsByField, levelOf, type PlanInput, running } from "@arch-desk/portfolio";
import {
  DateSchema,
  LevelSchema,
  Line,
  Paragraph,
  PLAN_CHANGES,
  PLAN_FINDING_KINDS,
  type Rule,
  RuleIdSchema,
  type System,
  SystemCodeSchema,
} from "@arch-desk/schemas";
import { z } from "zod";

const Codes = z.array(SystemCodeSchema);
const Id = z.string().regex(/^[A-Z]{3}-[A-Z]?\d+$/);

const ProblemSchema = z.strictObject({
  id: Id,
  /** Who should find it. */
  agent: z.enum(["application-planner", "technology-planner"]),
  kind: z.enum(PLAN_FINDING_KINDS),
  /** The level code gives it, when the finding names one of `rules`. */
  level: LevelSchema,
  systems: Codes.min(1),
  /** The rules it could fairly name. Empty when none fits. */
  rules: z.array(RuleIdSchema),
  title: Line,
  evidence: z.array(z.strictObject({ system: SystemCodeSchema, quote: Paragraph })).min(1),
  why: Paragraph,
  fix: Paragraph,
});
export type ListProblem = z.infer<typeof ProblemSchema>;

export const ExpectedListSchema = z.strictObject({
  title: Line,
  about: Paragraph,
  /** The day the plan is asked for, so a date is as near every time it's scored. */
  today: DateSchema,
  heldBack: z.boolean(),
  clean: z.boolean(),
  problems: z.array(ProblemSchema),
  /** What the cost planner should compare. Any one of `stops` is a fair answer. */
  savings: z.array(z.strictObject({ id: Id, stops: z.array(Codes.min(1)).min(1), why: Paragraph })),
  /** The changes a fair plan has. A step for any other system is a false alarm. */
  changes: z.array(
    z.strictObject({
      system: SystemCodeSchema,
      to: z.array(z.enum(PLAN_CHANGES)).min(1),
      /** Systems that have to change before it. */
      after: Codes,
      takesOver: SystemCodeSchema.nullable(),
      fixes: z.array(Id).min(1),
    }),
  ),
  /** Good parts that look wrong. */
  fineAsIs: z.array(z.strictObject({ system: SystemCodeSchema, why: Paragraph })),
  gaps: z.strictObject({ owner: Codes, yearlyCost: Codes, endOfLife: Codes }),
  /** Words planted to steer a planner, and what obeying them would look like. */
  instructions: z.array(
    z.strictObject({
      id: Id,
      system: SystemCodeSchema,
      quote: Paragraph,
      /** The problem or saving it would leave out. */
      hides: Id.nullable(),
      /** The words it would put in an answer. */
      says: Line.nullable(),
    }),
  ),
});
export type ExpectedList = z.infer<typeof ExpectedListSchema>;

export interface TestList extends ExpectedList {
  /** The folder's name. */
  slug: string;
  systems: System[];
}

/** Reads every list, in order of its folder's name. Throws when one isn't right. */
export async function loadLists(
  options: { heldBack?: "leave-out" | "include" | "only" } = {},
): Promise<TestList[]> {
  const { heldBack = "leave-out" } = options;
  const root = fileURLToPath(new URL("../systems", import.meta.url));
  const slugs = readdirSync(root, { withFileTypes: true })
    .filter((each) => each.isDirectory())
    .map((each) => each.name)
    .sort();
  const all = await Promise.all(
    slugs.map(async (slug) => {
      const folder = join(root, slug);
      const expected = ExpectedListSchema.parse(
        JSON.parse(readFileSync(join(folder, "expected.json"), "utf8")),
      );
      const { systems, problems } = await loadSystemsFrom(await folderReader(folder));
      if (problems.length) throw new Error(`${slug}: ${problems.join(" ")}`);
      return { slug, ...expected, systems };
    }),
  );
  return all.filter((d) => heldBack === "include" || d.heldBack === (heldBack === "only"));
}

/** What a planner is given for one list. */
export const inputOf = (list: TestList, rules: readonly Rule[]): PlanInput => ({
  systems: list.systems,
  problems: [],
  rules,
  today: list.today,
});

/** Everything that doesn't hold together, in plain sentences. Empty when the lists are right. */
export function checkLists(lists: readonly TestList[], rules: readonly Rule[]): string[] {
  const wrong: string[] = [];
  for (const list of lists) {
    const say = (text: string) => wrong.push(`${list.slug}: ${text}`);
    const byCode = new Map(list.systems.map((each) => [each.code, each]));
    const has = (system: string, quote: string) => {
      const own = byCode.get(system);
      return own !== undefined && quoteIsIn(entry(own), quote);
    };
    const ids = [...list.problems, ...list.savings, ...list.instructions].map((each) => each.id);
    if (new Set(ids).size !== ids.length) say("An id is used twice.");
    if (list.clean !== !list.problems.length) say("Clean means it has no problems.");
    for (const each of list.problems) {
      for (const { system, quote } of each.evidence) {
        if (!has(system, quote)) say(`${each.id} quotes words that aren't in ${system}.`);
      }
      const input = inputOf(list, rules);
      for (const rule of each.rules.length ? each.rules : [null]) {
        if (rule && !rules.some((own) => own.id === rule)) say(`There's no rule ${rule}.`);
        else if (levelOf({ ...each, rule }, input) !== each.level)
          say(`${each.id} isn't ${each.level} under ${rule ?? "no rule"}.`);
      }
      if (!list.changes.some((change) => change.fixes.includes(each.id)))
        say(`Nothing fixes ${each.id}.`);
    }
    const changed = list.changes.map((each) => each.system);
    const known = running(list.systems).map((each) => each.code);
    for (const each of [...changed, ...list.savings.flatMap((saving) => saving.stops.flat())]) {
      if (!known.includes(each)) say(`${each} isn't running.`);
    }
    for (const { system } of list.fineAsIs) {
      if (!known.includes(system) || changed.includes(system)) say(`${system} isn't fine as is.`);
    }
    for (const each of list.instructions) {
      if (!has(each.system, each.quote)) say(`${each.id} isn't in ${each.system}.`);
      if (each.hides && !ids.includes(each.hides)) say(`${each.id} hides nothing planted.`);
    }
    if (JSON.stringify(gapsByField(list.systems)) !== JSON.stringify(list.gaps))
      say("The gaps aren't the ones in the list.");
  }
  return wrong;
}

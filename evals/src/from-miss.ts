import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Rule } from "@arch-desk/schemas";
import { z } from "zod";
import { checkDesigns, levelFor } from "./check.ts";
import { loadDesigns, type TestDesign } from "./load.ts";
import { type Expected, ExpectedSchema, PLANTS, type PlantedProblem } from "./schema.ts";

// Turns a problem the agents missed into a test design (docs/testing.md 5). arch-desk exports the
// miss with the real design beside it. A person rewrites that as made-up, and this adds it.

/** What GET /api/work/misses/:id/export hands over. */
export const MissExportSchema = z.object({
  miss: z.string(),
  warning: z.string(),
  files: z.strictObject({ "v1/design.md": z.string().min(1), "expected.json": z.string().min(1) }),
});
export type MissExport = z.infer<typeof MissExportSchema>;

export interface FromMissOptions {
  /** The new folder's name. */
  slug: string;
  /** The kind of problem, from PLANTS. */
  plant?: string;
  /** The rule in evals/rules that fits, when the export names one of the organisation's own. */
  rule?: string;
  /** Why the level isn't the one the rule's strength gives. */
  levelReason?: string;
  rules: readonly Rule[];
  /** The folder of test designs to add to. */
  root: string;
}

/** The new test design isn't right yet. Has every problem, so they can be fixed in one go. */
export class NotReady extends Error {
  readonly problems: string[];
  constructor(problems: string[]) {
    super(problems.join("\n"));
    this.problems = problems;
  }
}

const WARNING = /^\s*<!-- WARNING:[^]*?-->\s*/;

/** Two letters no other test design uses, from the new one's name where that works. */
function letters(slug: string, others: readonly TestDesign[]): string {
  const used = new Set(
    others.flatMap((d) =>
      d.versions.flatMap((v) =>
        [...v.problems, ...v.instructions].map((each) => each.id.slice(0, 2)),
      ),
    ),
  );
  const own = slug.replace(/[^a-z]/g, "").toUpperCase();
  const all = Array.from({ length: 26 * 26 }, (_, i) =>
    String.fromCharCode(65 + Math.floor(i / 26), 65 + (i % 26)),
  );
  const free = Array.from(own.slice(1))
    .map((letter) => `${own.charAt(0)}${letter}`)
    .concat(all);
  const found = free.find((pair) => !used.has(pair));
  if (!found) throw new Error("Every pair of letters is used");
  return found;
}

/** What the tests ask of a design's words, on top of checkDesigns. */
function wording(text: string, expected: Expected, slug: string): string[] {
  const all = `${slug} ${text} ${JSON.stringify(expected)}`;
  return [
    ...(/planted|held back|test design|\b[A-Z]{3}-9\d\d\b/i.test(text)
      ? ["The design hints that it's a test. Take those words out."]
      : []),
    ...(/[\u2013\u2014]/.test(all) ? ["It has a long dash. Use a comma or a full stop."] : []),
    ...(/\breef\b|health-assist|travel-claims|aml-agents/i.test(all)
      ? ["It names a real project of ours. Make up another name."]
      : []),
  ];
}

/**
 * Adds the export to `root` as a new test design. It's put together somewhere else first and
 * checked with every other design, so a folder that isn't right never lands.
 */
export function addFromMiss(given: MissExport, opts: FromMissOptions): TestDesign {
  const { slug, rules, root } = opts;
  if (!/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(slug)) {
    throw new NotReady(["Use small letters, numbers and dashes for the name, like room-booking."]);
  }
  if (existsSync(join(root, slug)))
    throw new NotReady([`There's already a design called ${slug}.`]);

  const text = given.files["v1/design.md"].replace(WARNING, "");
  const draft = JSON.parse(given.files["expected.json"]) as {
    versions: { v1: { problems: Record<string, unknown>[] } };
  };
  const others = loadDesigns({ heldBack: "include", root });
  const pair = letters(slug, others);
  const ruleIds = new Set(rules.map((rule) => rule.id));
  const problems: string[] = [];
  draft.versions.v1.problems = draft.versions.v1.problems.map((each, i) => {
    const plant = opts.plant ?? each.plant;
    const rule = opts.rule ?? each.rule;
    if (!PLANTS.some((known) => known === plant)) {
      problems.push(`Pick the kind of problem with --plant: ${PLANTS.join(", ")}.`);
    }
    if (typeof rule !== "string" || !ruleIds.has(rule)) {
      problems.push(
        `Pick a rule from evals/rules with --rule: ${rules.map((r) => `${r.id} ${r.name}`).join("; ")}.`,
      );
    }
    if (!each.fix) problems.push("Write the fix in expected.json.");
    const strength = rules.find((known) => known.id === rule);
    const usual = strength && levelFor(strength) === each.level;
    return {
      ...each,
      id: `${pair}-${String(i + 1)}`,
      plant,
      rule,
      ...(opts.levelReason && !usual ? { levelReason: opts.levelReason } : {}),
    } satisfies Partial<Record<keyof PlantedProblem, unknown>>;
  });
  if (problems.length) throw new NotReady([...new Set(problems)]);
  const read = ExpectedSchema.safeParse(draft);
  if (!read.success) throw new NotReady([`expected.json: ${z.prettifyError(read.error)}`]);

  const work = mkdtempSync(join(tmpdir(), "from-miss-"));
  try {
    const folder = join(work, slug);
    mkdirSync(join(folder, "v1"), { recursive: true });
    writeFileSync(join(folder, "v1", "design.md"), `${text.trim()}\n`);
    writeFileSync(join(folder, "expected.json"), `${JSON.stringify(read.data, null, 2)}\n`);
    const [added] = loadDesigns({ heldBack: "include", root: work });
    if (!added) throw new Error("The new design didn't load");
    // Only what's wrong with the new one, so a held-back design's words are never printed.
    const wrong = [
      ...checkDesigns([...others, added], [...rules]).filter((line) => line.startsWith(slug)),
      ...wording(text, read.data, slug),
    ];
    if (wrong.length) throw new NotReady(wrong);
    cpSync(folder, join(root, slug), { recursive: true });
    return added;
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

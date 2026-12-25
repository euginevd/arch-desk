import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { type LoadedRules, loadRulesFolder } from "@arch-desk/engine";
import type { Rule } from "@arch-desk/schemas";
import { z } from "zod";
import { loadDesigns, type TestDesign } from "./load.ts";

// Test designs judged against an organisation's own rules. The rules stay in that organisation's
// repo: source.json says which one, at which commit, and lists only the rules' ids.

export const SETS = ["reef"] as const;
export type SetName = (typeof SETS)[number];

const SourceSchema = z.strictObject({
  repo: z.url(),
  commit: z.string().regex(/^[0-9a-f]{40}$/),
  must: z.array(z.string()).min(1),
  should: z.array(z.string()),
});
export type Source = z.infer<typeof SourceSchema>;

export interface DesignSet {
  source: Source;
  designs: TestDesign[];
}

export const setFolder = (name: SetName): string =>
  fileURLToPath(new URL(`../${name}/`, import.meta.url));

export function loadSet(name: SetName): DesignSet {
  const folder = setFolder(name);
  return {
    source: SourceSchema.parse(JSON.parse(readFileSync(`${folder}source.json`, "utf8"))),
    designs: loadDesigns({ heldBack: "include", root: `${folder}designs` }),
  };
}

/** Rules with an id and a strength and no words, for checking a set without its rules repo. */
export const bareRules = ({ must, should }: Source): Rule[] =>
  [...must, ...should].map((id) => ({
    id,
    name: id,
    owner: "The rules repo",
    type: id.startsWith("PRI") ? "principle" : id.startsWith("STD") ? "standard" : "pattern",
    strength: must.includes(id) ? "must" : "should",
    text: id,
    why: id,
    passes: id,
    fails: id,
    forProject: null,
    path: id,
  }));

/** Reads the real rules from a copy of their repo, and checks they're the ones the set names. */
export async function loadSetRules(source: Source, folder: string): Promise<LoadedRules> {
  const { rules, problems } = await loadRulesFolder(folder);
  const ids = (strength: Rule["strength"]) =>
    rules
      .filter((rule) => rule.strength === strength)
      .map((rule) => rule.id)
      .sort()
      .join();
  const same =
    ids("must") === [...source.must].sort().join() &&
    ids("should") === [...source.should].sort().join();
  return {
    rules,
    problems: same ? problems : [...problems, "The rules aren't the ones source.json lists."],
  };
}

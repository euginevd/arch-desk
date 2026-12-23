import * as good from "@arch-desk/schemas/samples";
import type { Rule } from "@arch-desk/schemas";
import type { Db } from "./db.ts";

export const RULE: Rule = {
  id: "STD-901",
  name: "Data stays home",
  owner: "Head of data",
  type: "standard",
  strength: "must",
  text: "Customer data stays in the home region.",
  why: "The law keeps its hold on it.",
  passes: "The database runs in the home region.",
  fails: "Names go to a model overseas.",
  forProject: null,
  path: "standards/std-901.md",
};

/** For tests: a published version of made-up rules, matching the samples in packages/schemas. */
export async function sampleRules(db: Db, orgId: string): Promise<void> {
  const { source, version, commit } = good.review.rules;
  await db.query(
    `INSERT INTO rules_versions
       (org_id, number, repo_full_name, branch, commit_sha, status, rules, loaded_by, published_by, published_at)
     VALUES ($1, $2, $3, 'main', $4, 'published', $5::jsonb, 'p-mei', 'p-mei', now())`,
    [orgId, version, source, commit, JSON.stringify([RULE])],
  );
}

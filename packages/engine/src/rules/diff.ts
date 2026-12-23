import type { Rule } from "@arch-desk/schemas";

/** Rule ids, each list in order. */
export interface RulesDiff {
  added: string[];
  changed: string[];
  removed: string[];
}

/** What the rule says. A file that only moved or got a new name hasn't changed the rule. */
const said = (rule: Rule) =>
  JSON.stringify([
    rule.name,
    rule.owner,
    rule.type,
    rule.strength,
    rule.text,
    rule.why,
    rule.passes,
    rule.fails,
    rule.forProject,
  ]);

/** What's different between two sets of rules, by id. */
export function diffRules(before: Rule[], after: Rule[]): RulesDiff {
  const old = new Map(before.map((rule) => [rule.id, said(rule)]));
  const now = new Map(after.map((rule) => [rule.id, said(rule)]));
  return {
    added: [...now.keys()].filter((id) => !old.has(id)).sort(),
    changed: [...now]
      .filter(([id, text]) => old.has(id) && old.get(id) !== text)
      .map(([id]) => id)
      .sort(),
    removed: [...old.keys()].filter((id) => !now.has(id)).sort(),
  };
}

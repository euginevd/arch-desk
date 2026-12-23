import type { Rule } from "../../api";

export const TYPE: Record<Rule["type"], { one: string; many: string }> = {
  principle: { one: "Principle", many: "Principles" },
  standard: { one: "Standard", many: "Standards" },
  pattern: { one: "Pattern", many: "Patterns" },
};

/** "1 rule", "2 rules". */
export const count = (n: number, one: string, many = `${one}s`) =>
  `${String(n)} ${n === 1 ? one : many}`;

/** "once", "2 times". */
export const times = (n: number) => (n === 1 ? "once" : `${String(n)} times`);

/** What a new version does, such as "2 rules added, 1 changed, 1 removed". */
export function changed({
  added,
  changed,
  removed,
}: Record<"added" | "changed" | "removed", number>): string {
  const parts = [
    { n: added, what: "added" },
    { n: changed, what: "changed" },
    { n: removed, what: "removed" },
  ].filter(({ n }) => n > 0);
  if (!parts.length) return "No rule is different";
  return parts
    .map(({ n, what }, at) => `${at === 0 ? count(n, "rule") : String(n)} ${what}`)
    .join(", ");
}

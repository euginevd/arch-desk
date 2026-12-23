import type { Rule } from "@arch-desk/schemas";

/** The rules as an agent reads them. */
export const ruleText = (rules: readonly Rule[]): string =>
  rules
    .map((rule) =>
      [
        `${rule.id}: ${rule.name} (${rule.type}, ${rule.strength}, owned by ${rule.owner})`,
        rule.text,
        `Why: ${rule.why}`,
        ...(rule.forProject ? [`For a project: ${rule.forProject}`] : []),
        `Passes: ${rule.passes}`,
        `Fails: ${rule.fails}`,
      ].join("\n"),
    )
    .join("\n\n");

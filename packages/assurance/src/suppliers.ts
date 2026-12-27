import type { Rule } from "@arch-desk/schemas";
import { ruleText } from "@arch-desk/engine";
import { suppliersSchema } from "./answers.ts";
import type { ApprovedDesign } from "./design-threats.ts";
import { clip, type Phase } from "./review.ts";
import { DRAFTER } from "./team.ts";

// Checks (docs/analysts.md 2, step 4). The drafter lists the suppliers the signed design
// names, and what the published rules ask of each that the design doesn't show. Code checks that
// each one is really named there, and that each gap names a real rule.

/** The published rules, as they are when the suppliers are checked. */
export interface RulesGiven {
  number: number | null;
  rules: readonly Rule[];
}

/** Something a rule asks for that the design doesn't show. */
export interface SupplierGap {
  rule: string;
  missing: string;
}

export interface Supplier {
  name: string;
  /** What the system relies on it for. */
  reliesOn: string;
  /** The design's own words that name it. */
  quote: string;
  /** Who the design says looks after it, or null when it names nobody. */
  owner: string | null;
  gaps: SupplierGap[];
  step: number;
}

export interface SupplierCheck {
  /** The version of the rules they were checked against. */
  rules: number | null;
  suppliers: Supplier[];
}

/** What's missing for one supplier, in a line. */
export const gapsOf = ({ gaps }: Pick<Supplier, "gaps">): string =>
  gaps.map(({ rule, missing }) => `${missing.replace(/[.\s]+$/, "")} (${rule}).`).join(" ");

/** The suppliers with something still missing. */
export const withGaps = (check: SupplierCheck | null): Supplier[] =>
  check?.suppliers.filter((each) => each.gaps.length > 0) ?? [];

/**
 * Asks the drafter for the suppliers, inside a phase. Null when nobody could check them,
 * because the design's words were deleted for being old or there are no published rules.
 */
export async function askForSuppliers(
  phase: Phase,
  { design, rules }: { design: ApprovedDesign; rules: RulesGiven | null },
): Promise<SupplierCheck | null> {
  if (design.text === null || !rules?.rules.length) return null;
  const { answer, by } = await phase.ask(DRAFTER, "checking the suppliers", {
    job: "check-suppliers",
    input: {
      design: {
        ...{ record: design.recordId, name: design.name, version: design.version },
        conditions: design.conditions,
        text: clip(design.text, 200_000),
      },
      rules: ruleText(rules.rules),
    },
    output: suppliersSchema({
      design: design.text,
      rules: new Set(rules.rules.map((each) => each.id)),
    }),
  });
  const suppliers: Supplier[] = [];
  for (const each of answer.suppliers) {
    const step = await phase.record("check_supplier", by, {
      title: `Check ${each.name}`,
      result: `${each.reliesOn} ${each.gaps.length ? `Missing: ${gapsOf(each)}` : "Nothing is missing."}`,
      evidence: each.quote,
      tags: [...new Set(each.gaps.map((gap) => gap.rule))],
    });
    suppliers.push({ ...each, step: step.n });
  }
  if (!suppliers.length) {
    await phase.record("check_supplier", by, {
      title: "Check the suppliers",
      result: "The design names no suppliers.",
    });
  }
  return { rules: rules.number, suppliers };
}

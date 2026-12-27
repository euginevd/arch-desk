import { type Finding, higher, type Level } from "@arch-desk/schemas";

// The threats of a signed design, which is where the tests come from (ARC-40). They're the
// threats in the model locked with the decision, then the security reviewer's findings it doesn't
// cover. With no model it's the findings alone. Nothing else in a go-live review knows which it was.

/** One threat to test for. */
export interface DesignThreat {
  /** The finding's id, or the threat's own in the full model. */
  id: string;
  title: string;
  /** Where in the design. */
  where: string;
  why: string;
  level: Level;
  /** The rule it breaks, when it came from a finding. */
  rule: string | null;
  /** A finding the design says it fixed, or a risk someone accepted, is worth testing too. */
  status: Finding["status"];
}

/** A full threat model of the design, as far as testing needs it. */
export interface DesignThreatModel {
  threats: readonly (Pick<DesignThreat, "id" | "title" | "where" | "why" | "level"> & {
    /** The design's findings this threat covers, so each one is tested for once. */
    findings?: readonly string[];
  })[];
}

/** An approved design, as a go-live review starts from it. */
export interface ApprovedDesign {
  /** The signed record, such as DR-0007. */
  recordId: string;
  designId: string;
  name: string;
  version: number;
  summary: string;
  conditions: readonly { text: string; owner: string; dueOn: string }[];
  findings: readonly Finding[];
  /** The design's own words, or null once they were deleted for being old. */
  text: string | null;
  threatModel?: DesignThreatModel | null;
}

const SECURITY = "security-architect@";

/** What to test for: every threat in the full model, then the security findings it doesn't cover. */
export function threatsOf(
  design: Pick<ApprovedDesign, "findings" | "threatModel">,
): DesignThreat[] {
  const byId = new Map(design.findings.map((each) => [each.id, each]));
  const model = design.threatModel?.threats ?? [];
  const covered = new Set(model.flatMap((each) => each.findings ?? []));
  const modelled = model.map(({ findings = [], ...threat }): DesignThreat => {
    const own = findings.flatMap((id) => byId.get(id) ?? []);
    return {
      ...threat,
      level: own.reduce<Level>((level, each) => higher(level, each.level), threat.level),
      rule: own[0]?.rule ?? null,
      status: own[0]?.status ?? "open",
    };
  });
  const found = design.findings
    .filter((each) => !covered.has(each.id) && each.raisedBy.some((by) => by.startsWith(SECURITY)))
    .map(({ id, title, where, why, level, rule, status }) => ({
      ...{ id, title, where, why, level, rule, status },
    }));
  return [...modelled, ...found];
}

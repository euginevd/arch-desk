import {
  agentWords,
  type Condition,
  type DecisionRecord,
  type DesignResult,
  type Finding,
  type OpenPoint,
} from "@arch-desk/schemas";
import { highest, type Join, type RaisedFinding } from "./answers.ts";

// Turns the chief reviewer's answer into the findings and the draft. The levels, the result and
// what counts as a disagreement on level are worked out here, so no wording can change them.

export interface Drafted {
  findings: Finding[];
  draft: Pick<
    DecisionRecord,
    "summary" | "conditions" | "openPoints" | "result" | "tradeOffs" | "draftedBy" | "draftedAt"
  >;
}

/**
 * The agents' own instructions call each other architects. People here know them as reviewers, and a
 * solution architect is someone who sends designs in, so that one stays as it was written.
 */
const asReviewers = (text: string) =>
  text
    .replace(/\b(enterprise|domain|security) architect\b/gi, "$1 reviewer")
    .replace(/\b(four|no|the|every|each|all) architect(s?)\b/gi, "$1 reviewer$2");

const who = (ref: string) => agentWords(ref);
const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const list = (items: string[]) =>
  items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1) ?? ""}`;

/** The day this many days after an instant. */
const after = (at: string, days: number) =>
  new Date(Date.parse(at) + days * 86_400_000).toISOString().slice(0, 10);

/** Who gave which level, when they differ. */
function levelsDiffer(finding: Finding): string | null {
  const levels = new Set(finding.reasons.map((each) => each.level));
  if (levels.size < 2) return null;
  const said = finding.reasons.map((each) => `the ${who(each.agent)} says ${each.level}`);
  return `${sentence(list(said))}. It stays ${finding.level} until you decide.`;
}

/** The result the open findings allow (docs/ai-reviewers.md 4.1). */
export function resultFor(findings: readonly Finding[]): DesignResult {
  const open = findings.filter((each) => each.status === "open");
  if (!open.length) return "approve";
  const worst = highest(open);
  return { high: "send-back", medium: "approve-with-conditions", low: "approve" }[
    worst
  ] as DesignResult;
}

export function draftFrom(given: {
  join: Join;
  raised: readonly RaisedFinding[];
  /** The version before's findings, still in the form they were saved in. */
  earlier: readonly Finding[];
  tradeOffs: DecisionRecord["tradeOffs"];
  draftedBy: string;
  at: string;
}): Drafted {
  const { join, raised, earlier, at } = given;
  const byRef = new Map(raised.map((each) => [each.ref, each]));
  // A problem that's still there keeps the id it had, so people can follow it across versions.
  const kept = new Map(
    join.earlier.flatMap((each) => (each.sameAs ? [[each.sameAs, each.id]] : [])),
  );
  const taken = Math.max(0, ...earlier.map((each) => Number(each.id.slice(2))));
  let next = taken;
  const newId = () => `F-${String(++next).padStart(2, "0")}`;

  const conditions: Condition[] = [];
  const idOf = new Map<string, string>();
  const findings = join.groups.map((group): Finding => {
    const own = group.findings.flatMap((ref) => byRef.get(ref) ?? []);
    const level = highest(own);
    // The words that show it best: a quote from whoever rated it highest.
    const top = own.filter((each) => each.level === level);
    const lead = top.find((each) => each.evidence.kind === "quoted") ?? top[0];
    if (!lead) throw new Error("A group has no finding");
    const id = group.findings.map((ref) => kept.get(ref)).find(Boolean) ?? newId();
    for (const ref of group.findings) idOf.set(ref, id);
    if (level === "medium" && group.condition) {
      const { text, owner, days } = group.condition;
      conditions.push({ text: `${id}: ${text}`, owner, dueOn: after(at, days) });
    }
    return {
      id,
      title: group.title,
      rule: lead.rule,
      where: group.where,
      evidence: lead.evidence,
      level,
      why: group.why,
      fix: group.fix,
      raisedBy: [...new Set(own.map((each) => each.by))],
      reasons: own.map(({ by, level, why, evidence }) => ({ agent: by, level, why, evidence })),
      status: "open",
      fixedAt: null,
      exceptionId: null,
    };
  });

  for (const each of join.earlier) {
    const was = earlier.find((finding) => finding.id === each.id);
    if (!was || each.sameAs) continue;
    findings.push(
      each.now === "fixed"
        ? { ...was, status: "fixed", fixedAt: at, exceptionId: null }
        : // Nobody raised it this time, and the design doesn't show the change, so it stays open.
          { ...was, status: "open", fixedAt: null, exceptionId: null, why: each.why },
    );
  }

  const order = { high: 0, medium: 1, low: 2 };
  const open = findings
    .filter((each) => each.status === "open")
    .sort((a, b) => order[a.level] - order[b.level]);
  const openPoints: OpenPoint[] = [
    ...open.flatMap((each): OpenPoint[] => {
      const text = levelsDiffer(each);
      return text ? [{ kind: "disagreement", findingId: each.id, text }] : [];
    }),
    ...join.disagreements.map((each): OpenPoint => ({
      kind: "disagreement",
      findingId: idOf.get(each.findings[0] ?? "") ?? "",
      text: each.text,
    })),
    ...open.map((each): OpenPoint => ({
      kind: "open-finding",
      findingId: each.id,
      text: each.title,
    })),
  ];
  // A medium finding carried over from the last version has no condition yet, so it gets its fix.
  for (const each of open) {
    if (each.level === "medium" && !conditions.some((c) => c.text.startsWith(`${each.id}:`))) {
      conditions.push({
        text: `${each.id}: ${each.fix}`,
        owner: "Solution architect",
        dueOn: after(at, 30),
      });
    }
  }

  return {
    findings: findings.sort((a, b) => a.id.localeCompare(b.id, "en", { numeric: true })),
    draft: {
      summary: asReviewers(join.summary),
      conditions,
      openPoints,
      result: resultFor(findings),
      tradeOffs: given.tradeOffs,
      draftedBy: given.draftedBy,
      draftedAt: at,
    },
  };
}

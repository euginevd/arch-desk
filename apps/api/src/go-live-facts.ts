import {
  assessControls,
  type ControlResult,
  factsMark,
  type GoLiveFact,
  type GoLiveFacts,
  isOpen,
  resultOf,
} from "@arch-desk/assurance";
import type {
  FixMade,
  Review,
  ReviewFinding,
  ReviewProposal,
  Reviews,
  ReviewThreat,
} from "./reviews.ts";

// What a go-live decision rests on, as the review has it at this moment. The draft, the signature
// and the page all read it from here, so they can't disagree.

export interface Evidence {
  threats: ReviewThreat[];
  findings: ReviewFinding[];
  proposals: ReviewProposal[];
  made: FixMade[];
  facts: GoLiveFacts;
  controls: ControlResult[];
  /** What the evidence allows, before anyone decides. */
  result: ReturnType<typeof resultOf>;
  /** True when the draft was written from exactly this evidence. */
  draftFresh: boolean;
}

/** Confirmed findings with no fix to approve or make. A rejected one needs another. */
export const needFixes = (
  findings: readonly ReviewFinding[],
  proposals: readonly ReviewProposal[],
): ReviewFinding[] =>
  findings.filter(
    (f) =>
      f.status === "confirmed" &&
      isOpen(f) &&
      !proposals.some((p) => p.finding === f.id && p.kind === "fix" && p.status !== "rejected"),
  );

/**
 * Confirmed findings with an approved fix the project team hasn't made. When the same test still
 * broke on a retest after they made it, it's theirs to make again.
 */
export const toMake = (
  findings: readonly ReviewFinding[],
  proposals: readonly ReviewProposal[],
  made: readonly FixMade[],
): ReviewFinding[] =>
  findings.filter((f) => {
    if (f.status !== "confirmed" || !isOpen(f)) return false;
    if (!proposals.some((p) => p.finding === f.id && p.kind === "fix" && p.status === "approved")) {
      return false;
    }
    const last = made.find((each) => each.finding === f.id);
    return !last || (f.retest?.outcome === "broke" && f.retest.at > last.at);
  });

/** Findings the team says it fixed, and nothing has retested since. */
export const toRetest = (
  findings: readonly ReviewFinding[],
  made: readonly FixMade[],
): ReviewFinding[] =>
  findings.filter((f) => {
    const last = made.find((each) => each.finding === f.id);
    return f.status === "confirmed" && !!last && (!f.retest || f.retest.at < last.at);
  });

const factOf = (f: ReviewFinding, threats: readonly ReviewThreat[]): GoLiveFact => ({
  ...{ id: f.id, test: f.test, title: f.title, status: f.status, owner: f.owner },
  ...{ expiresOn: f.expiresOn, severity: f.severity, why: f.why, fix: f.fix, reason: f.reason },
  threat: threats.find((each) => each.from && f.threats.includes(each.id))?.from ?? null,
  retest: f.retest && { outcome: f.retest.outcome, step: f.retest.step, at: f.retest.at },
});

/** Null until the tests have run. */
export async function evidenceOf(data: Reviews, review: Review): Promise<Evidence | null> {
  if (!review.proposed) return null;
  const [threats, findings, proposals, made] = await Promise.all([
    data.threats(review.id),
    data.findings(review.id),
    data.proposals(review.id),
    data.fixesMade(review.id),
  ]);
  const facts: GoLiveFacts = {
    system: review.systemName ?? review.systemId,
    systemVersion: review.commitSha
      ? `${review.repoFullName ?? ""} at ${review.commitSha.slice(0, 12)}`.trim()
      : (review.target ?? "Not recorded"),
    tested: review.target !== null,
    proposed: review.proposed,
    findings: findings.map((each) => factOf(each, threats)),
    proposals,
    untested: [
      ...(review.scope?.untested ?? []),
      // A threat the architect left out of the plan wasn't tested either, so the record says so.
      ...threats
        .filter((each) => each.status === "dropped")
        .map((each) => ({
          threat: each.from ?? each.id,
          title: each.title,
          level: each.level ?? ("medium" as const),
          why: `A reviewer left it out of the tests: ${each.reason ?? "no reason was given"}`,
        })),
    ],
    suppliers: review.controls?.suppliers ?? null,
  };
  const mappings = review.controls?.mappings ?? [];
  return {
    ...{ threats, findings, proposals, made, facts },
    controls: assessControls(mappings, [...facts.findings], proposals, facts.tested),
    result: resultOf(facts),
    draftFresh: review.draft?.facts === factsMark(facts, mappings),
  };
}

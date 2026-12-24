import { goLiveRecord, parseMap } from "@arch-desk/assurance";
import { type Condition, type GoLiveResult, GoLiveDecisionSchema } from "@arch-desk/schemas";
import type { Db } from "./db.ts";
import { approvedDesign, inForce } from "./go-live-design.ts";
import { type Evidence, evidenceOf } from "./go-live-facts.ts";
import { isCurrent } from "./go-live-stage.ts";
import { companyOf } from "./brand.ts";
import { buildPack, packTrace, sha256 } from "./pack.ts";
import { type Review, reviews, waitsForArchitect } from "./reviews.ts";
import type { Worker } from "./roles.ts";

// Signing the go-live decision. Everything it rests on is read again with the review held, so
// what's signed is what was there, and the result can't be better than the evidence allows.

export class CantSign extends Error {
  readonly status: 400 | 403 | 409;
  readonly reason: string;
  constructor(status: CantSign["status"], reason: string, message: string) {
    super(message);
    this.status = status;
    this.reason = reason;
  }
}

export interface Signing {
  result: GoLiveResult;
  reasons: string;
  conditions: Condition[];
  /** Why the approved design itself was wrong. It goes back to its team with a no-go. */
  designWrong: string | null;
}

/** The results the evidence allows, best first. */
export const allowedResults = (computed: GoLiveResult): GoLiveResult[] =>
  (["go", "go-with-conditions", "no-go"] as const).slice(
    { go: 0, "go-with-conditions": 1, "no-go": 2 }[computed],
  );

/** Every agent that worked on the review, as `name@version`. */
export async function agentsOf(db: Db, reviewId: string): Promise<string[]> {
  const { rows } = await db.query<{ ref: string }>(
    `SELECT DISTINCT agent || '@' || agent_version AS ref FROM review_events
      WHERE review_id = $1 AND agent IS NOT NULL AND agent_version IS NOT NULL ORDER BY ref`,
    [reviewId],
  );
  return rows.map((row) => row.ref);
}

/** Why this person can't sign it, whatever they decide. Null when they can. */
export async function signerProblem(
  db: Db,
  review: Review,
  worker: Pick<Worker, "id">,
): Promise<string | null> {
  if (!review.design) return "This review is from before go-live reviews started from a design.";
  const { rows } = await db.query<{ submitted: boolean; made: boolean }>(
    `SELECT EXISTS (SELECT 1 FROM design_versions
                     WHERE design_id = $1 AND submitted_by = $2) AS submitted,
            EXISTS (SELECT 1 FROM review_fixes_made
                     WHERE review_id = $3 AND made_by = $2) AS made`,
    [review.design.id, worker.id, review.id],
  );
  if (rows[0]?.submitted) return "You submitted this design, so someone else decides it.";
  if (rows[0]?.made) return "You made a fix in this review, so someone else decides it.";
  return null;
}

function check(evidence: Evidence, asked: Signing, today: string) {
  const { result, conditions, designWrong } = asked;
  if (!allowedResults(evidence.result).includes(result)) {
    throw new CantSign(
      409,
      "evidence",
      evidence.result === "no-go"
        ? "A high finding is still open, so it can only be a no-go."
        : "Something wasn't tested, fixed or settled, so it can't be a plain go.",
    );
  }
  if (result === "go" && conditions.length) {
    throw new CantSign(400, "conditions", "A plain go has no conditions. Use go with conditions.");
  }
  if (result === "go-with-conditions" && !conditions.length) {
    throw new CantSign(400, "conditions", "Go with conditions needs at least one condition.");
  }
  if (conditions.some((each) => each.dueOn <= today)) {
    throw new CantSign(400, "conditions", "Each condition needs a due date after today.");
  }
  if (designWrong && result !== "no-go") {
    throw new CantSign(400, "design", "If the design was wrong, the decision is a no-go.");
  }
  const ended = evidence.findings.filter(
    (each) => each.status === "accepted_risk" && (each.expiresOn ?? "") <= today,
  );
  if (ended.length) {
    const ids = ended.map((each) => each.id).join(", ");
    throw new CantSign(409, "evidence", `The accepted risk on ${ids} has ended. Look at it again.`);
  }
}

/** Signs, or throws CantSign. The one it replaces links to it, and it links back. */
export const signGoLive = (
  db: Db,
  id: string,
  worker: Pick<Worker, "id" | "name" | "orgId">,
  asked: Signing,
): Promise<void> =>
  db.transaction(async (tx) => {
    const data = reviews(tx);
    const held = await waitsForArchitect(tx, id);
    const review = await data.review(id);
    if (!held || review?.orgId !== worker.orgId || !review.design) {
      const signed = review?.status === "signed";
      throw new CantSign(
        409,
        "not-ready",
        signed
          ? "This decision is already signed. A change needs a new review."
          : "Only a review with a drafted decision can be signed.",
      );
    }
    const problem = await signerProblem(tx, review, worker);
    if (problem) throw new CantSign(403, "own-design", problem);
    const now = await inForce(tx, review.orgId, review.design.id);
    const design = await approvedDesign(tx, review.orgId, review.design.decisionId);
    if (!now || !design || !isCurrent(review, now)) {
      throw new CantSign(
        409,
        "design-changed",
        "The design has a newer signed version. Test that.",
      );
    }
    const evidence = await evidenceOf(data, review);
    if (!evidence || !review.draft || !evidence.draftFresh) {
      throw new CantSign(
        409,
        "changed",
        "Something changed since the decision was drafted. Draft it again first.",
      );
    }
    const signedAt = new Date().toISOString();
    check(evidence, asked, signedAt.slice(0, 10));

    // One at a time for each design, so two signatures can't both think they're the newest.
    await tx.query("SELECT 1 FROM designs WHERE id = $1 FOR UPDATE", [design.designId]);
    const { rows: old } = await tx.query<{ id: string }>(
      `SELECT id FROM decision_records
        WHERE design_id = $1 AND kind = 'go-live' AND status = 'signed' FOR UPDATE`,
      [design.designId],
    );
    const { rows: next } = await tx.query<{ id: string }>(
      "SELECT 'GL-' || lpad(nextval('decision_numbers')::text, 4, '0') AS id",
    );
    const agents = await agentsOf(tx, review.id);
    const by = { id: worker.id, name: worker.name };
    const parsed = GoLiveDecisionSchema.safeParse(
      goLiveRecord({
        id: next[0]?.id ?? "",
        designRecordId: design.recordId,
        facts: evidence.facts,
        mappings: review.controls?.mappings ?? [],
        draft: review.draft,
        agents: agents.length ? agents : [review.draft.draftedBy],
        models: [review.model ?? "Not recorded"],
        replaces: old[0]?.id ?? null,
        signed: {
          result: asked.result,
          conditions: asked.conditions,
          designWrong: asked.designWrong,
          signature: { by, at: signedAt, reasons: asked.reasons },
        },
      }),
    );
    if (!parsed.success) {
      const why = parsed.error.issues[0]?.message ?? "The record isn't whole.";
      throw new CantSign(409, "not-whole", why);
    }
    const record = parsed.data;
    const issued = JSON.stringify(record);
    const steps = await data.steps(review.id);
    const trace = packTrace(review, steps);
    const signoff = {
      result: asked.result,
      reasons: asked.reasons,
      conditions: asked.conditions.map((each, i) => ({ ...each, id: `c${String(i + 1)}` })),
      designWrong: asked.designWrong,
      signedBy: by,
      signedAt,
      traceSha256: sha256(JSON.stringify(trace)),
    };
    const checked = review.systemMap ? parseMap(review.systemMap) : null;
    const html = buildPack({
      company: await companyOf(tx, worker.orgId),
      ...{ review, record, designName: design.name, steps, signoff },
      map: checked?.ok ? checked.map : null,
      threats: evidence.threats,
      findings: evidence.findings,
      proposals: evidence.proposals,
      made: evidence.made,
      controls: evidence.controls,
    });
    const done = await data.signOff(
      review,
      { ...signoff, packSha256: sha256(html) },
      { html, trace },
      { record, issued, sha256: sha256(issued), agents: record.versions.agents },
    );
    if (!done) throw new CantSign(409, "not-ready", "Only a drafted decision can be signed.");
  });

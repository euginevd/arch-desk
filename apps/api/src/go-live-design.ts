import type { ApprovedDesign } from "@arch-desk/assurance";
import { DecisionRecordSchema } from "@arch-desk/schemas";
import type { Db } from "./db.ts";
import { designs } from "./designs.ts";
import { threatModels } from "./threat-models.ts";

// The signed design a go-live review starts from. It's read from the record exactly as it was
// issued, so the tests come from what the reviewer signed and nothing later.

/** The signed record in force for a design, and the version of the design it's about. */
export interface InForce {
  decisionId: string;
  version: number;
  signedAt: string;
}

export async function inForce(db: Db, orgId: string, designId: string): Promise<InForce | null> {
  const { rows } = await db.query<{ id: string; version: number; decided_at: Date }>(
    `SELECT r.id, v.design_version AS version, r.decided_at
       FROM decision_records r JOIN design_reviews v ON v.id = r.review_id
      WHERE r.org_id = $1 AND r.design_id = $2 AND r.kind = 'design' AND r.status = 'signed'`,
    [orgId, designId],
  );
  const row = rows[0];
  return row
    ? {
        decisionId: row.id,
        version: row.version,
        signedAt: new Date(row.decided_at).toISOString(),
      }
    : null;
}

/** The design as a review tests against it. Null when that record was never signed. */
export async function approvedDesign(
  db: Db,
  orgId: string,
  decisionId: string | null,
): Promise<ApprovedDesign | null> {
  if (!decisionId) return null;
  const { rows } = await db.query<{ design_id: string; issued: string }>(
    `SELECT design_id, issued FROM decision_records
      WHERE org_id = $1 AND id = $2 AND kind = 'design' AND issued IS NOT NULL`,
    [orgId, decisionId],
  );
  const row = rows[0];
  if (!row) return null;
  const record = DecisionRecordSchema.parse(JSON.parse(row.issued));
  const version = await designs(db).version(orgId, row.design_id, record.versions.design);
  // Only the one that was locked with this decision. One written later isn't what was signed, and
  // without any, the tests come from the security reviewer's findings (design-threats.ts).
  const kept = await threatModels(db).current(orgId, row.design_id, record.versions.design);
  const threatModel = kept?.decision === record.id && {
    threats: kept.model.threats.map(({ id, title, where, how, level, findings }) => ({
      ...{ id, title, where, level, findings },
      why: how,
    })),
  };
  return {
    recordId: record.id,
    designId: row.design_id,
    name: record.designName,
    version: record.versions.design,
    summary: record.summary,
    conditions: record.conditions.map(({ text, owner, dueOn }) => ({ text, owner, dueOn })),
    findings: record.findings,
    // Old text is deleted when the organisation says so. The record, and its threats, stay.
    text: version && !version.textDeletedAt ? version.text : null,
    threatModel: threatModel || null,
  };
}

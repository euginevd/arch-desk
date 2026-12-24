import type { Db } from "./db.ts";
import { reviews, can, type Worker } from "./roles.ts";
import { decisionsSeen } from "./work.ts";

// The record behind each audit entry, so the log can link to it. An entry names one only when this
// person can open it: an administrator can't open a design, and never sees a draft.

export interface AuditRecord {
  kind: "decision" | "exception" | "design";
  id: string;
}

const text = (value: unknown) => (typeof value === "string" ? value : "");

/** By an entry's id, the record it's about. Entries with none are left out. */
export async function auditRecords(
  db: Db,
  worker: Worker,
  entries: readonly number[],
): Promise<Map<number, AuditRecord>> {
  const { orgId, roles } = worker;
  const { rows } = await db.query<{
    id: string | number;
    action: string;
    detail: Record<string, unknown>;
  }>("SELECT id, action, detail FROM audit_log WHERE id = ANY($1::bigint[])", [entries]);
  const named = (key: string) => [
    ...new Set(rows.map((row) => text(row.detail[key])).filter(Boolean)),
  ];
  const [decisions, exceptions] = await Promise.all([
    can(roles, "decisions.read")
      ? db.query<{ id: string; design_id: string; version: number }>(
          `SELECT r.id, r.design_id, v.design_version AS version
             FROM decision_records r JOIN design_reviews v ON v.id = r.review_id
            WHERE r.org_id = $1 AND r.kind = 'design'
              AND (r.id = ANY($2::text[]) OR r.design_id = ANY($3::text[]))
              AND ($4::text[] IS NULL OR r.status = ANY($4::text[]))`,
          [orgId, named("decision"), named("design"), decisionsSeen(worker) ?? null],
        )
      : { rows: [] },
    // Renewing one makes a new record, and that's the one that opens.
    can(roles, "exceptions.read")
      ? db.query<{ named: string; id: string }>(
          `WITH RECURSIVE chain AS (
             SELECT e.id AS named, e.id FROM design_exceptions e
               JOIN designs d ON d.id = e.design_id
              WHERE d.org_id = $1 AND e.id = ANY($2::text[])
             UNION ALL
             SELECT c.named, n.id FROM chain c JOIN design_exceptions n ON n.extends = c.id)
           SELECT named, id FROM chain c
            WHERE NOT EXISTS (SELECT 1 FROM design_exceptions n WHERE n.extends = c.id)`,
          [orgId, named("exception")],
        )
      : { rows: [] },
  ]);

  const recordOf = (action: string, detail: Record<string, unknown>): AuditRecord | null => {
    const latest = exceptions.rows.find((each) => each.named === detail.exception);
    const exception = latest && { kind: "exception" as const, id: latest.id };
    if (exception && action.startsWith("exception.")) return exception;
    const design = text(detail.design);
    const decision =
      decisions.rows.find((each) => each.id === detail.decision) ??
      // The decision that came of the version it's about, for someone who can't open the design.
      (design && !reviews(worker)
        ? decisions.rows.find(
            (each) => each.design_id === design && each.version === Number(detail.version),
          )
        : undefined);
    if (decision) return { kind: "decision", id: decision.id };
    if (exception) return exception;
    return design && reviews(worker) ? { kind: "design", id: design } : null;
  };
  return new Map(
    rows.flatMap(({ id, action, detail }) => {
      const record = recordOf(action, detail);
      return record ? [[Number(id), record] as const] : [];
    }),
  );
}

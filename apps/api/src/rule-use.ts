import type { Db } from "./db.ts";
import type { ReviewStatus } from "./designs.ts";

// How reviews have gone against each rule. A review used a rule once an architect was handed it,
// and a rule was broken in a review whose findings name it and aren't fixed.

export interface OpenReview {
  id: string;
  status: ReviewStatus;
  design: { id: string; name: string; version: number };
  /** It has an open finding against this rule. */
  broken: boolean;
}

export function ruleUse(db: Db) {
  return {
    /** By rule: every review that used it, and those this month that found it broken. */
    async counts(orgId: string): Promise<Map<string, { reviews: number; broken: number }>> {
      const { rows } = await db.query<{ rule: string; reviews: number; broken: number }>(
        `SELECT rule, sum(used)::int AS reviews, sum(broke)::int AS broken FROM (
           SELECT b.rule, count(DISTINCT r.id) AS used, 0 AS broke
             FROM design_reviews r
             CROSS JOIN LATERAL jsonb_array_elements(r.briefs) AS brief
             CROSS JOIN LATERAL jsonb_array_elements_text(brief -> 'rules') AS b (rule)
            WHERE r.org_id = $1 GROUP BY b.rule
           UNION ALL
           SELECT f.rule, 0, count(DISTINCT f.review_id)
             FROM design_findings f
             JOIN decision_records d ON d.review_id = f.review_id
            WHERE d.org_id = $1 AND f.status <> 'fixed'
              AND d.created_at >= date_trunc('month', now(), 'UTC')
            GROUP BY f.rule) each_rule
          GROUP BY rule`,
        [orgId],
      );
      return new Map(rows.map(({ rule, ...counts }) => [rule, counts]));
    },

    /**
     * Reviews not decided yet whose version of the rules has this one, newest first. With
     * teamIds, only those teams' designs. Only a design's latest version counts.
     */
    async open(orgId: string, rule: string, teamIds?: readonly string[]): Promise<OpenReview[]> {
      const { rows } = await db.query<{
        id: string;
        status: ReviewStatus;
        design_id: string;
        name: string;
        design_version: number;
        broken: boolean;
      }>(
        `SELECT r.id, r.status, r.design_id, d.name, r.design_version,
                EXISTS (SELECT 1 FROM design_findings f
                         WHERE f.review_id = r.id AND f.rule = $2 AND f.status = 'open') AS broken
           FROM design_reviews r
           JOIN designs d ON d.id = r.design_id
           JOIN rules_versions v ON v.org_id = r.org_id AND v.number = r.rules_version
          WHERE r.org_id = $1 AND r.status IN ('queued', 'running', 'stopped', 'drafted')
            AND v.rules @> jsonb_build_array(jsonb_build_object('id', $2::text))
            AND ($3::text[] IS NULL OR d.team_id = ANY($3::text[]))
            AND NOT EXISTS (SELECT 1 FROM design_versions n
                             WHERE n.design_id = r.design_id AND n.version > r.design_version)
          ORDER BY r.created_at DESC, r.id`,
        [orgId, rule, teamIds ?? null],
      );
      return rows.map((row) => ({
        id: row.id,
        status: row.status,
        design: { id: row.design_id, name: row.name, version: row.design_version },
        broken: row.broken,
      }));
    },
  };
}

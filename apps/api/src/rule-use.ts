import { verdictsIn } from "@arch-desk/architecture";
import type { Brief, RecordStatus } from "@arch-desk/schemas";
import type { Db } from "./db.ts";
import type { Handed, ReviewStatus } from "./designs.ts";

// How reviews have gone against each rule. A review used a rule once an architect was handed it,
// and a rule was broken in a review whose findings name it and aren't fixed.

export interface OpenReview {
  id: string;
  status: ReviewStatus;
  design: { id: string; name: string; version: number };
  /** It has an open finding against this rule. */
  broken: boolean;
}

/** How reviews went against one rule. A review counts once, whichever reviewers had the rule. */
export interface RuleCoverage {
  /** Reviews whose reviewers were given the rule. */
  supplied: number;
  /** Of those, how each one came out. `unclear`: they looked, and the design didn't settle it. */
  compliant: number;
  nonCompliant: number;
  unclear: number;
  /** They were given it, and there's no answer on it: still running, stopped or not recorded. */
  notAssessed: number;
  /** Different findings against it that aren't fixed, from reviews drafted this month, and ever. */
  findingsThisMonth: number;
  findings: number;
  /** How many designs those findings are in. Two or more and it keeps happening. */
  designs: number;
}

/** A finding against one rule, on a record this person may open. */
export interface RuleFinding {
  finding: string;
  level: string;
  status: string;
  decision: { id: string; status: RecordStatus; at: string };
  design: { name: string; version: number };
  /** The version of the standards that review used. It never changes. */
  standards: number;
}

const NONE: RuleCoverage = {
  ...{ supplied: 0, compliant: 0, nonCompliant: 0, unclear: 0, notAssessed: 0 },
  ...{ findingsThisMonth: 0, findings: 0, designs: 0 },
};

export function ruleUse(db: Db) {
  return {
    /** By rule: what reviews were given it, what they said about it, and what they found. */
    async coverage(orgId: string): Promise<(rule: string) => RuleCoverage> {
      const [reviews, found] = await Promise.all([
        // The answers are sealed, so they're read here and not in the query.
        db.query<{ briefs: Brief[]; answers: Pick<Handed, "checked">[]; broken: string[] }>(
          `SELECT r.briefs, r.answers,
                  ARRAY(SELECT f.rule FROM design_findings f
                         WHERE f.review_id = r.id AND f.status <> 'fixed') AS broken
             FROM design_reviews r WHERE r.org_id = $1`,
          [orgId],
        ),
        db.query<{ rule: string; findings: number; month: number; designs: number }>(
          `SELECT f.rule, count(DISTINCT (d.design_id, f.id))::int AS findings,
                  count(DISTINCT (d.design_id, f.id)) FILTER (
                    WHERE d.created_at >= date_trunc('month', now(), 'UTC'))::int AS month,
                  count(DISTINCT d.design_id)::int AS designs
             FROM design_findings f
             JOIN decision_records d ON d.review_id = f.review_id
            WHERE d.org_id = $1 AND f.status <> 'fixed'
            GROUP BY f.rule`,
          [orgId],
        ),
      ]);
      const all = new Map<string, RuleCoverage>();
      const at = (rule: string) => {
        const now = all.get(rule) ?? { ...NONE };
        all.set(rule, now);
        return now;
      };
      for (const { briefs, answers, broken } of reviews.rows) {
        const said = answers.map((each) => verdictsIn(each.checked));
        const says = (rule: string, key: "met" | "broken" | "unclear") =>
          said.some((each) => each[key].includes(rule));
        for (const rule of new Set(briefs.flatMap((brief) => brief.rules))) {
          const now = at(rule);
          now.supplied += 1;
          // One reviewer finding a problem outweighs another who found none.
          if (broken.includes(rule) || says(rule, "broken")) now.nonCompliant += 1;
          else if (says(rule, "met")) now.compliant += 1;
          else if (says(rule, "unclear")) now.unclear += 1;
          else now.notAssessed += 1;
        }
      }
      for (const { rule, findings, month, designs } of found.rows) {
        Object.assign(at(rule), { findings, designs, findingsThisMonth: month });
      }
      return (rule) => all.get(rule) ?? NONE;
    },

    /** The findings against a rule that aren't fixed, newest record first. With statuses, only those records. */
    async findings(
      orgId: string,
      rule: string,
      statuses?: readonly RecordStatus[],
    ): Promise<RuleFinding[]> {
      const { rows } = await db.query<{
        finding: string;
        level: string;
        status: string;
        decision: string;
        decision_status: RecordStatus;
        at: Date;
        name: string;
        version: number;
        standards: number;
      }>(
        `SELECT f.id AS finding, f.level, f.status, d.id AS decision, d.status AS decision_status,
                COALESCE(d.decided_at, d.created_at) AS at, s.name,
                r.design_version AS version, r.rules_version AS standards
           FROM design_findings f
           JOIN design_reviews r ON r.id = f.review_id
           JOIN decision_records d ON d.review_id = r.id
           JOIN designs s ON s.id = r.design_id
          WHERE d.org_id = $1 AND f.rule = $2 AND f.status <> 'fixed'
            AND ($3::text[] IS NULL OR d.status = ANY($3::text[]))
          ORDER BY d.created_at DESC, f.id LIMIT 20`,
        [orgId, rule, statuses ?? null],
      );
      return rows.map((row) => ({
        ...{ finding: row.finding, level: row.level, status: row.status },
        decision: {
          ...{ id: row.decision, status: row.decision_status },
          at: new Date(row.at).toISOString(),
        },
        design: { name: row.name, version: row.version },
        standards: row.standards,
      }));
    },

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

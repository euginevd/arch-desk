import type { Db } from "./db.ts";
import { evidenceOf } from "./go-live-facts.ts";
import { type Stage, stageOf } from "./go-live-stage.ts";
import { reviewBody, type ReviewBody } from "./go-live-view.ts";
import { type Review, reviews } from "./reviews.ts";
import { can, type Worker } from "./roles.ts";
import { type System, systems } from "./systems.ts";

// Go-live as people see it: the list of systems and where each one is, and one system's page. A
// project team sees only what's built from its own designs, and only what's theirs to act on.

export interface GoLiveRow {
  design: { id: string; name: string; team: string; version: number };
  stage: Stage;
  /** When the last thing happened. */
  since: string;
  /** The go-live decision in force, if there is one. */
  decision: { id: string; result: string } | null;
}

/** A review from before go-live started from designs. It can be opened, and not changed. */
export interface OldReview {
  id: string;
  system: string;
  status: Review["status"];
  result: string | null;
  createdAt: string;
}

export interface PastReview {
  id: string;
  status: Review["status"];
  designVersion: number | null;
  startedAt: string;
  decision: {
    id: string;
    result: string;
    signedBy: string;
    signedAt: string;
    replacedBy: string | null;
  } | null;
}

export interface GoLivePage {
  design: {
    id: string;
    name: string;
    team: { id: string; name: string };
    /** The signed record the tests come from. */
    record: { id: string; version: number; signedAt: string };
  };
  system: System | null;
  stage: Stage;
  review: ReviewBody | null;
  /** False when an earlier review is open. Nothing on it can change. */
  latest: boolean;
  history: PastReview[];
}

interface DesignRow {
  id: string;
  name: string;
  team_id: string;
  team: string;
  decision_id: string;
  version: number;
  decided_at: Date;
  latest: number;
  go_live: string | null;
  go_live_result: string | null;
}

/** Whether the person acts on every system here, or only on their own teams' part. */
export const seesAll = (worker: Pick<Worker, "roles">) => can(worker.roles, "testing.run");

const DESIGNS = `
  SELECT d.id, d.name, d.team_id, t.name AS team, r.id AS decision_id, v.design_version AS version,
         r.decided_at, (SELECT max(n.version) FROM design_versions n WHERE n.design_id = d.id) AS latest,
         g.id AS go_live, w.signoff->>'result' AS go_live_result
    FROM decision_records r
    JOIN designs d ON d.id = r.design_id
    JOIN project_teams t ON t.id = d.team_id
    JOIN design_reviews v ON v.id = r.review_id
    LEFT JOIN decision_records g ON g.design_id = d.id AND g.kind = 'go-live' AND g.status = 'signed'
    LEFT JOIN reviews w ON w.id = g.go_live_review_id
   WHERE r.org_id = $1 AND r.kind = 'design' AND r.status = 'signed' AND d.ai_system
     AND ($2::text[] IS NULL OR d.team_id = ANY($2::text[]))`;

/** A project team isn't told what the tests found until an architect has looked at it. */
const forTeam = (stage: Stage): Stage =>
  stage.waitingOn === "architect" && !["approve-endpoint", "start"].includes(stage.key)
    ? { ...stage, says: "With a named architect" }
    : stage;

export function goLivePages(db: Db) {
  const data = reviews(db);
  const store = systems(db);

  const designs = async (worker: Worker, only: string | null = null) => {
    const { rows } = await db.query<DesignRow>(
      `${DESIGNS} AND ($3::text IS NULL OR d.id = $3) ORDER BY r.decided_at DESC LIMIT 200`,
      [worker.orgId, seesAll(worker) ? null : worker.teams.map((team) => team.id), only],
    );
    return rows;
  };

  async function standing(orgId: string, row: DesignRow) {
    const [system, [review = null]] = await Promise.all([
      store.ofDesign(orgId, row.id),
      data.list({ orgId, designId: row.id, limit: 1 }),
    ]);
    const evidence =
      review?.status === "waiting_for_sign_off" ? await evidenceOf(data, review) : null;
    const signedAt = new Date(row.decided_at).toISOString();
    const stage = stageOf({
      design: { decisionId: row.decision_id, version: row.version, signedAt },
      latestVersion: row.latest,
      ...{ system, review, evidence },
    });
    return { system, review, stage, signedAt };
  }

  return {
    async rows(worker: Worker): Promise<GoLiveRow[]> {
      const found = await designs(worker);
      return Promise.all(
        found.map(async (row) => {
          const { stage, review, system, signedAt } = await standing(worker.orgId, row);
          const at = [review?.updatedAt, system?.endpoint?.addedAt, signedAt].flatMap(
            (x) => x ?? [],
          );
          return {
            design: { id: row.id, name: row.name, team: row.team, version: row.version },
            stage: seesAll(worker) ? stage : forTeam(stage),
            since: at.toSorted().at(-1) ?? signedAt,
            decision:
              row.go_live && row.go_live_result
                ? { id: row.go_live, result: row.go_live_result }
                : null,
          };
        }),
      );
    },

    /** Reviews no design is behind. Only a named architect sees them, because no team owns one. */
    async old(worker: Worker): Promise<OldReview[]> {
      if (!seesAll(worker)) return [];
      const { rows } = await db.query<{
        id: string;
        system: string;
        status: Review["status"];
        result: string | null;
        created_at: Date;
      }>(
        `SELECT r.id, s.name AS system, r.status, r.signoff->>'result' AS result, r.created_at
           FROM reviews r JOIN ai_systems s ON s.id = r.system_id
          WHERE r.org_id = $1 AND r.design_id IS NULL ORDER BY r.created_at DESC LIMIT 100`,
        [worker.orgId],
      );
      return rows.map(({ created_at, ...row }) => ({
        ...row,
        createdAt: new Date(created_at).toISOString(),
      }));
    },

    /** One system's page, with its latest review or an earlier one. Null when it isn't theirs. */
    async page(
      worker: Worker,
      designId: string,
      reviewId: string | null,
    ): Promise<GoLivePage | null> {
      const [row] = await designs(worker, designId);
      if (!row) return null;
      const { system, review: latest, stage, signedAt } = await standing(worker.orgId, row);
      const shown = reviewId ? await data.review(reviewId) : latest;
      if (reviewId && shown?.design?.id !== designId) return null;
      const all = seesAll(worker);
      return {
        design: {
          id: row.id,
          name: row.name,
          team: { id: row.team_id, name: row.team },
          record: { id: row.decision_id, version: row.version, signedAt },
        },
        system,
        stage: all ? stage : forTeam(stage),
        review: shown && (await reviewBody(db, shown, worker)),
        latest: shown?.id === latest?.id,
        history: await past(worker.orgId, designId),
      };
    },
  };

  async function past(orgId: string, designId: string): Promise<PastReview[]> {
    const { rows } = await db.query<{
      id: string;
      status: Review["status"];
      design_version: number | null;
      created_at: Date;
      record: string | null;
      result: string | null;
      signed_by: string | null;
      decided_at: Date | null;
      replaced_by: string | null;
    }>(
      `SELECT r.id, r.status, r.design_version, r.created_at, k.id AS record,
              r.signoff->>'result' AS result, p.name AS signed_by, k.decided_at, k.replaced_by
         FROM reviews r
         LEFT JOIN decision_records k ON k.go_live_review_id = r.id
         LEFT JOIN people p ON p.id = k.decided_by
        WHERE r.org_id = $1 AND r.design_id = $2 ORDER BY r.created_at DESC LIMIT 50`,
      [orgId, designId],
    );
    return rows.map((row) => ({
      id: row.id,
      status: row.status,
      designVersion: row.design_version,
      startedAt: new Date(row.created_at).toISOString(),
      decision:
        row.record && row.result && row.signed_by && row.decided_at
          ? {
              id: row.record,
              result: row.result,
              signedBy: row.signed_by,
              signedAt: new Date(row.decided_at).toISOString(),
              replacedBy: row.replaced_by,
            }
          : null,
    }));
  }
}

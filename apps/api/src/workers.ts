import { isFeature } from "./catalogue.ts";
import type { Db } from "./db.ts";
import type { Role, Worker } from "./roles.ts";

/** Someone with a role in the workspace, or null. Read on every request, so a change counts at once. */
export async function findWorker(db: Db, id: string): Promise<Worker | null> {
  const { rows } = await db.query<{
    id: string;
    name: string;
    email: string;
    org_id: string;
    org_name: string;
    roles: Role[];
    features: string[];
    work_login: boolean;
    logo: string | null;
    named: boolean;
  }>(
    `SELECT p.id, p.name, p.email, o.id AS org_id, o.name AS org_name,
            jsonb_agg(r.role ORDER BY r.role) AS roles,
            (SELECT coalesce(jsonb_agg(f.feature ORDER BY f.feature), '[]')
               FROM org_features f WHERE f.org_id = o.id) AS features,
            EXISTS (SELECT 1 FROM work_logins w WHERE w.person_id = p.id) AS work_login,
            (SELECT l.sha256 FROM workspace_logos l WHERE l.org_id = o.id) AS logo,
            o.named_at IS NOT NULL AS named
       FROM people p
       JOIN person_roles r ON r.person_id = p.id
       JOIN organisations o ON o.id = r.org_id
      WHERE p.id = $1
      GROUP BY p.id, o.id
      ORDER BY o.id
      LIMIT 1`,
    [id],
  );
  const row = rows[0];
  if (!row) return null;
  const teams = await db.query<{ id: string; name: string }>(
    `SELECT t.id, t.name FROM project_teams t JOIN project_team_members m ON m.team_id = t.id
      WHERE m.person_id = $1 AND t.org_id = $2 ORDER BY t.name`,
    [id, row.org_id],
  );
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    orgId: row.org_id,
    orgName: row.org_name,
    roles: row.roles,
    teams: teams.rows,
    features: row.features.filter(isFeature),
    workLogin: row.work_login,
    logo: row.logo,
    named: row.named,
  };
}

import type { Db } from "./db.ts";
import { ROLES } from "./roles.ts";

// The demo data: a fictional organisation, synthetic people, and health-assist as the AI system
// under review. Safe to run again: anything already there is left alone.
export const DEMO_ORG = {
  id: "health-assist",
  name: "Health Assist (sample)",
  features: ["assurance-team"],
} as const;
/** A second made-up organisation that older versions added. A local database may still have it. */
export const OLD_DEMO_ORG = { id: "bank-assist", name: "Bank Assist (sample)" } as const;

/** Has every role, so one click on the sign-in page shows the whole app. */
export const DEMO_USER = {
  id: "p-casey",
  name: "Casey Morgan",
  email: "casey@health-assist.example",
} as const;

export const DEMO_PEOPLE = [
  { id: "p-priya", name: "Priya Natarajan", email: "priya@health-assist.example" },
  { id: "p-tom", name: "Tom Walsh", email: "tom@health-assist.example" },
  { id: "p-mei", name: "Mei Tanaka", email: "mei@health-assist.example" },
  { id: "p-sam", name: "Sam Okafor", email: "sam@health-assist.example" },
  { id: "p-jordan", name: "Jordan Lee", email: "jordan@health-assist.example" },
  { id: "p-alex", name: "Alex Reid", email: "alex@health-assist.example" },
] as const;

const DEMO_ROLES = [
  { personId: "p-tom", role: "project_team" },
  { personId: "p-alex", role: "named_architect" },
  { personId: "p-priya", role: "named_architect" },
  { personId: "p-mei", role: "rules_owner" },
  { personId: "p-sam", role: "risk_audit" },
  { personId: "p-jordan", role: "administrator" },
] as const;

const DEMO_SYSTEMS = [
  {
    id: "health-assist-ivy",
    orgId: "health-assist",
    name: "Ivy, the member assistant",
    description: "A fictional health insurer's AI agent and the specialist agents behind it.",
    // Its sources (the repository and the test endpoint) are connected in Go-live testing.
  },
] as const;

export async function seedDemo(db: Db): Promise<void> {
  await db.transaction(async (tx) => {
    const org = DEMO_ORG;
    const inserted = await tx.query<{ id: string }>(
      "INSERT INTO organisations (id, name) VALUES ($1, $2) ON CONFLICT (id) DO NOTHING RETURNING id",
      [org.id, org.name],
    );
    // Older demos started without the demo user, so it's added to those too.
    const added = await tx.query<{ id: string }>(
      "INSERT INTO people (id, name, email) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING RETURNING id",
      [DEMO_USER.id, DEMO_USER.name, DEMO_USER.email],
    );
    if (added.rows.length) {
      for (const role of ROLES) {
        await tx.query("INSERT INTO person_roles (person_id, org_id, role) VALUES ($1, $2, $3)", [
          DEMO_USER.id,
          org.id,
          role,
        ]);
      }
    }
    const joinClaims = () =>
      tx.query(
        `INSERT INTO project_team_members (team_id, person_id)
         SELECT id, $1 FROM project_teams WHERE id = 'claims' AND org_id = $2 ON CONFLICT DO NOTHING`,
        [DEMO_USER.id, org.id],
      );
    // Only a new organisation gets its starting teams and people: changes made since are kept.
    if (inserted.rows.length === 0) {
      if (added.rows.length) await joinClaims();
      return;
    }
    for (const feature of org.features) {
      await tx.query("INSERT INTO org_features (org_id, feature) VALUES ($1, $2)", [
        org.id,
        feature,
      ]);
    }
    for (const person of DEMO_PEOPLE) {
      await tx.query(
        "INSERT INTO people (id, name, email) VALUES ($1, $2, $3) ON CONFLICT (id) DO NOTHING",
        [person.id, person.name, person.email],
      );
    }
    for (const each of DEMO_ROLES) {
      await tx.query(
        "INSERT INTO person_roles (person_id, org_id, role) VALUES ($1, 'health-assist', $2) ON CONFLICT DO NOTHING",
        [each.personId, each.role],
      );
    }
    await tx.query(
      "INSERT INTO project_teams (id, org_id, name) VALUES ('claims', 'health-assist', 'Claims') ON CONFLICT DO NOTHING",
    );
    await joinClaims();
    await tx.query(
      "INSERT INTO project_team_members (team_id, person_id) VALUES ('claims', 'p-tom') ON CONFLICT DO NOTHING",
    );
    for (const system of DEMO_SYSTEMS) {
      await tx.query(
        `INSERT INTO ai_systems (id, org_id, name, description)
         VALUES ($1, $2, $3, $4) ON CONFLICT (id) DO NOTHING`,
        [system.id, system.orgId, system.name, system.description],
      );
    }
  });
}

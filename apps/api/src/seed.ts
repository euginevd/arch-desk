import type { Db } from "./db.ts";

// The demo data: two fictional organisations, synthetic people, and health-assist as the AI
// system under review. Safe to run again: anything already there is left alone.
export const DEMO_ORGS = [
  { id: "health-assist", name: "Health Assist (sample)", features: ["assurance-team"] },
  {
    id: "bank-assist",
    name: "Bank Assist (sample)",
    features: ["assurance-team", "trust-page"],
  },
] as const;

export const DEMO_PEOPLE = [
  {
    id: "p-priya",
    name: "Priya Natarajan",
    email: "priya@health-assist.example",
    architect: false,
  },
  { id: "p-tom", name: "Tom Walsh", email: "tom@health-assist.example", architect: false },
  { id: "p-mei", name: "Mei Tanaka", email: "mei@health-assist.example", architect: false },
  { id: "p-sam", name: "Sam Okafor", email: "sam@health-assist.example", architect: false },
  { id: "p-jordan", name: "Jordan Lee", email: "jordan@health-assist.example", architect: false },
  { id: "p-alex", name: "Alex Reid", email: "alex@arcvault.example", architect: true },
] as const;

const DEMO_MEMBERSHIPS = [
  { personId: "p-priya", orgId: "health-assist", role: "customer_admin" },
  { personId: "p-priya", orgId: "bank-assist", role: "customer_member" },
  { personId: "p-tom", orgId: "health-assist", role: "customer_member" },
] as const;

const DEMO_ROLES = [
  { personId: "p-tom", role: "project_team" },
  { personId: "p-alex", role: "named_architect" },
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
    // Its sources (the repository and the test endpoint) are connected from the desk.
  },
] as const;

export async function seedDemo(db: Db): Promise<void> {
  await db.transaction(async (tx) => {
    for (const org of DEMO_ORGS) {
      const inserted = await tx.query<{ id: string }>(
        "INSERT INTO organisations (id, name) VALUES ($1, $2) ON CONFLICT (id) DO NOTHING RETURNING id",
        [org.id, org.name],
      );
      // Only a new organisation gets its starting modules: switches made since are kept.
      if (inserted.rows.length === 0) continue;
      for (const feature of org.features) {
        await tx.query("INSERT INTO org_features (org_id, feature) VALUES ($1, $2)", [
          org.id,
          feature,
        ]);
      }
    }
    for (const person of DEMO_PEOPLE) {
      await tx.query(
        "INSERT INTO people (id, name, email, architect) VALUES ($1, $2, $3, $4) ON CONFLICT (id) DO NOTHING",
        [person.id, person.name, person.email, person.architect],
      );
    }
    for (const each of DEMO_MEMBERSHIPS) {
      await tx.query(
        "INSERT INTO memberships (person_id, org_id, role) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING",
        [each.personId, each.orgId, each.role],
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

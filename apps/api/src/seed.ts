import type { Db } from "./db.ts";
import { ROLES } from "./roles.ts";

// The demo data: a fictional organisation, synthetic people, and health-assist as the AI system
// under review. Safe to run again: anything already there is left alone.
export const DEMO_ORG = {
  id: "health-assist",
  /** Until the install names its own (DEMO_COMPANY). */
  name: "Financial Group",
  features: ["assurance-team"],
} as const;
/** A second made-up organisation that older versions added. A local database may still have it. */
export const OLD_DEMO_ORG = { id: "bank-assist", name: "Bank Assist (sample)" } as const;

/** What older versions called it, and its people's addresses. A demo started then takes the new ones. */
const OLD_NAMES = ["Health Assist (sample)", "Sample company"];
const OLD_EMAILS = ["@health-assist.example", "@demo.example"];

/** Where the seeded people get their mail. The .example ending belongs to nobody. */
const EMAILS = "@financialgroup.example";

/** Has every role, so one click on the sign-in page shows the whole app. */
export const DEMO_USER = {
  id: "p-casey",
  name: "Casey Morgan",
  email: "casey@financialgroup.example",
} as const;

/** Two ids keep the names these people had first, because older demos hold work under them. */
export const DEMO_PEOPLE = [
  { id: "p-priya", name: "Priya Natarajan", email: "priya@financialgroup.example" },
  { id: "p-tom", name: "Sam Rivera", email: "sam@financialgroup.example" },
  { id: "p-mei", name: "Mei Tanaka", email: "mei@financialgroup.example" },
  { id: "p-sam", name: "Nia Okafor", email: "nia@financialgroup.example" },
  { id: "p-jordan", name: "Jordan Lee", email: "jordan@financialgroup.example" },
  { id: "p-noah", name: "Noah Williams", email: "noah@financialgroup.example" },
  { id: "p-alex", name: "Alex Reid", email: "alex@financialgroup.example" },
  { id: "p-grace", name: "Grace Lim", email: "grace@financialgroup.example" },
  { id: "p-omar", name: "Omar Haddad", email: "omar@financialgroup.example" },
] as const;

/** Older demos had other names for them. The second one needs the address the first gives up. */
const RENAMED = [
  { id: "p-sam", from: "Sam Okafor" },
  { id: "p-tom", from: "Tom Walsh" },
] as const;

const DEMO_ROLES = [
  { personId: "p-tom", role: "project_team" },
  { personId: "p-noah", role: "reviewer" },
  { personId: "p-alex", role: "named_architect" },
  { personId: "p-priya", role: "named_architect" },
  { personId: "p-mei", role: "rules_owner" },
  { personId: "p-sam", role: "risk_audit" },
  { personId: "p-grace", role: "lead_reviewer" },
  { personId: "p-jordan", role: "administrator" },
  { personId: "p-omar", role: "operator" },
] as const;

const DEMO_SYSTEMS = [
  {
    id: "health-assist-ivy",
    orgId: "health-assist",
    name: "Ivy, the member assistant",
    description: "The health insurer's AI agent and the specialist agents behind it.",
    // Its sources (the repository and the test endpoint) are connected in Go-live testing.
  },
] as const;

/** Who a new install starts with: one person for each role on offer. */
const FIRST_PEOPLE = ["p-tom", "p-alex", "p-grace", "p-jordan"];

/**
 * A new install's organisation, its four people and their team. No designs, reviews or rules: all
 * of those come from people using the app. An organisation that's already there is left alone.
 */
export async function startEmpty(db: Db, company: string = DEMO_ORG.name): Promise<boolean> {
  return db.transaction(async (tx) => {
    const { rows } = await tx.query(
      "INSERT INTO organisations (id, name) VALUES ($1, $2) ON CONFLICT (id) DO NOTHING RETURNING id",
      [DEMO_ORG.id, company],
    );
    if (!rows.length) return false;
    // The other two teams are switched on in Platform, Features.
    await tx.query(
      "INSERT INTO org_features (org_id, feature) VALUES ($1, 'architecture-team') ON CONFLICT DO NOTHING",
      [DEMO_ORG.id],
    );
    for (const id of FIRST_PEOPLE) {
      const person = DEMO_PEOPLE.find((each) => each.id === id);
      const role = DEMO_ROLES.find((each) => each.personId === id)?.role;
      if (!person || !role) throw new Error(`${id} isn't one of the people it starts with`);
      await tx.query("INSERT INTO people (id, name, email) VALUES ($1, $2, $3)", [
        person.id,
        person.name,
        person.email,
      ]);
      await tx.query("INSERT INTO person_roles (person_id, org_id, role) VALUES ($1, $2, $3)", [
        person.id,
        DEMO_ORG.id,
        role,
      ]);
    }
    await tx.query(
      `INSERT INTO project_teams (id, org_id, name, architect_id)
       VALUES ('claims', $1, 'Financial crime', 'p-alex')`,
      [DEMO_ORG.id],
    );
    await tx.query(
      "INSERT INTO project_team_members (team_id, person_id) VALUES ('claims', 'p-tom')",
    );
    return true;
  });
}

/**
 * A demo that started with other roles gets the four. Grace is its lead reviewer, and Jordan its only
 * admin. Omar goes, and what he did stays in the records under his name. The old roles can't be given
 * to anyone now, so this changes nothing a second time.
 */
export async function giveFourRoles(db: Db): Promise<boolean> {
  return db.transaction(async (tx) => {
    await tx.query("SELECT 1 FROM organisations WHERE id = $1 FOR UPDATE", [DEMO_ORG.id]);
    const grace = DEMO_PEOPLE.find((each) => each.id === "p-grace");
    // Someone removed since still has their row in people, so Grace is only added to a demo that never had them.
    const added = await tx.query(
      "INSERT INTO people (id, name, email) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING RETURNING id",
      [grace?.id, grace?.name, grace?.email],
    );
    const gone = await tx.query<{ person_id: string }>(
      `DELETE FROM person_roles WHERE org_id = $1
          AND ((person_id = 'p-grace' AND role = 'chief_architect')
            OR (person_id = 'p-jordan' AND role IN ('chief_architect', 'operator'))
            OR (person_id = 'p-omar' AND role = 'operator'))
        RETURNING person_id`,
      [DEMO_ORG.id],
    );
    if (added.rows.length || gone.rows.some((each) => each.person_id === "p-grace")) {
      await tx.query(
        "INSERT INTO person_roles (person_id, org_id, role) VALUES ('p-grace', $1, 'lead_reviewer') ON CONFLICT DO NOTHING",
        [DEMO_ORG.id],
      );
    } else if (!gone.rows.length) return false;
    await tx.query("INSERT INTO audit_log (org_id, action) VALUES ($1, 'demo.four-roles')", [
      DEMO_ORG.id,
    ]);
    return true;
  });
}

/** What the automated checks start from: more people, and one for every role. */
export async function seedDemo(db: Db, company: string = DEMO_ORG.name): Promise<void> {
  await db.transaction(async (tx) => {
    const org = { ...DEMO_ORG, name: company };
    await tx.query("UPDATE organisations SET name = $1 WHERE id = $2 AND name = ANY($3)", [
      org.name,
      org.id,
      [DEMO_ORG.name, ...OLD_NAMES],
    ]);
    for (const before of OLD_EMAILS) {
      // Someone added since may have the new address already. Then the old one stays.
      await tx.query(
        `UPDATE people p SET email = replace(email, $1, $2) WHERE email LIKE '%' || $1
           AND NOT EXISTS (SELECT 1 FROM people o WHERE o.email = replace(p.email, $1, $2))`,
        [before, EMAILS],
      );
    }
    for (const { id, from } of RENAMED) {
      const now = DEMO_PEOPLE.find((person) => person.id === id);
      if (!now) continue;
      // Someone else may have the address by now. Then the old name stays.
      await tx.query(
        `UPDATE people SET name = $1, email = $2 WHERE id = $3 AND name = $4
           AND NOT EXISTS (SELECT 1 FROM people WHERE email = $2 AND id <> $3)`,
        [now.name, now.email, id, from],
      );
    }
    // The team kept its id when the demo became a bank's. A name someone changed since stays.
    await tx.query(
      "UPDATE project_teams SET name = 'Financial crime' WHERE id = 'claims' AND org_id = $1 AND name = 'Claims'",
      [org.id],
    );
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
    // And before there was a reviewer.
    const reviewer = DEMO_PEOPLE.find((each) => each.id === "p-noah");
    if (!inserted.rows.length && reviewer) {
      const late = await tx.query(
        "INSERT INTO people (id, name, email) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING RETURNING id",
        [reviewer.id, reviewer.name, reviewer.email],
      );
      if (late.rows.length) {
        await tx.query(
          "INSERT INTO person_roles (person_id, org_id, role) VALUES ($1, $2, 'reviewer')",
          [reviewer.id, org.id],
        );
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
      "INSERT INTO project_teams (id, org_id, name) VALUES ('claims', 'health-assist', 'Financial crime') ON CONFLICT DO NOTHING",
    );
    // Who looks after the team, unless someone has been picked since.
    await tx.query(
      `UPDATE project_teams SET architect_id = 'p-alex' WHERE id = 'claims' AND architect_id IS NULL
          AND EXISTS (SELECT 1 FROM person_roles WHERE person_id = 'p-alex' AND role = 'named_architect')`,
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

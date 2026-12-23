import { randomBytes } from "node:crypto";
import type { Db } from "./db.ts";
import { passkeyData } from "./passkeys.ts";
import type { Role } from "./roles.ts";

// Who can use the workspace, their roles and their project teams. Every change is logged in the
// same transaction that makes it.

export interface PersonRow {
  id: string;
  name: string;
  email: string;
  roles: Role[];
  /** The ids of their project teams. */
  teams: string[];
  /** They've added a passkey, so they can sign in. */
  joined: boolean;
}

export interface Access {
  roles: Role[];
  teams: string[];
}

export type Refusal = "missing" | "last-administrator" | "taken" | "no-team" | "team-exists";
export class PeopleRefused extends Error {
  readonly reason: Refusal;
  constructor(reason: Refusal, message: string) {
    super(message);
    this.reason = reason;
  }
}

/** A readable id from the words, with a random tail so two never clash. */
const idFrom = (words: string, prefix = "") => {
  const slug = words
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return `${prefix}${slug ? `${slug}-` : ""}${randomBytes(3).toString("hex")}`;
};

const added = (now: readonly string[], before: readonly string[]) =>
  now.filter((each) => !before.includes(each));

export function people(db: Db) {
  const keys = passkeyData(db);

  async function list(orgId: string, id?: string, from: Db = db): Promise<PersonRow[]> {
    const { rows } = await from.query<PersonRow>(
      `SELECT p.id, p.name, p.email,
              jsonb_agg(r.role ORDER BY r.created_at, r.role) AS roles,
              (SELECT coalesce(jsonb_agg(t.id ORDER BY t.name), '[]')
                 FROM project_team_members m JOIN project_teams t ON t.id = m.team_id
                WHERE m.person_id = p.id AND t.org_id = $1) AS teams,
              EXISTS (SELECT 1 FROM passkeys k WHERE k.person_id = p.id) AS joined
         FROM people p JOIN person_roles r ON r.person_id = p.id AND r.org_id = $1
        WHERE $2::text IS NULL OR p.id = $2
        GROUP BY p.id ORDER BY p.name, p.id`,
      [orgId, id ?? null],
    );
    return rows;
  }

  async function find(orgId: string, id: string, from: Db): Promise<PersonRow> {
    const [person] = await list(orgId, id, from);
    if (!person) throw new PeopleRefused("missing", "No such person.");
    return person;
  }

  /** One change to the workspace's people at a time, so two can't each remove the other. */
  const locked = <T>(orgId: string, work: (tx: Db) => Promise<T>) =>
    db.transaction(async (tx) => {
      await tx.query("SELECT 1 FROM organisations WHERE id = $1 FOR UPDATE", [orgId]);
      return work(tx);
    });

  async function keepAdministrator(tx: Db, orgId: string, without: string) {
    const { rows } = await tx.query(
      `SELECT 1 FROM person_roles
        WHERE org_id = $1 AND role = 'administrator' AND person_id <> $2 LIMIT 1`,
      [orgId, without],
    );
    if (rows.length === 0) {
      throw new PeopleRefused(
        "last-administrator",
        "They're the only administrator. Make someone else one first.",
      );
    }
  }

  /** Sets exactly these roles and teams. */
  async function setAccess(tx: Db, orgId: string, id: string, access: Access) {
    const known = await tx.query<{ id: string }>(
      "SELECT id FROM project_teams WHERE org_id = $1 AND id = ANY($2::text[])",
      [orgId, access.teams],
    );
    if (known.rows.length < access.teams.length) {
      throw new PeopleRefused("no-team", "No such project team.");
    }
    await tx.query(
      "DELETE FROM person_roles WHERE person_id = $1 AND org_id = $2 AND role <> ALL($3::text[])",
      [id, orgId, access.roles],
    );
    await tx.query(
      `INSERT INTO person_roles (person_id, org_id, role)
       SELECT $1, $2, unnest($3::text[]) ON CONFLICT DO NOTHING`,
      [id, orgId, access.roles],
    );
    await tx.query(
      `DELETE FROM project_team_members m USING project_teams t
        WHERE t.id = m.team_id AND t.org_id = $2 AND m.person_id = $1
          AND m.team_id <> ALL($3::text[])`,
      [id, orgId, access.teams],
    );
    await tx.query(
      `INSERT INTO project_team_members (team_id, person_id)
       SELECT unnest($2::text[]), $1 ON CONFLICT DO NOTHING`,
      [id, access.teams],
    );
  }

  return {
    list,

    async teams(orgId: string): Promise<{ id: string; name: string }[]> {
      const { rows } = await db.query<{ id: string; name: string }>(
        "SELECT id, name FROM project_teams WHERE org_id = $1 ORDER BY name",
        [orgId],
      );
      return rows;
    },

    async addTeam(orgId: string, name: string, byId: string) {
      const id = idFrom(name);
      return db.transaction(async (tx) => {
        const { rows } = await tx.query(
          `INSERT INTO project_teams (id, org_id, name) VALUES ($1, $2, $3)
           ON CONFLICT (org_id, name) DO NOTHING RETURNING id`,
          [id, orgId, name],
        );
        if (rows.length === 0) {
          throw new PeopleRefused("team-exists", "There's already a team with that name.");
        }
        await keys.audit({ orgId, actorId: byId }, "team.add", { team: id, name }, tx);
        return { id, name };
      });
    },

    /** Adds a person and makes their one-time sign-in link. The token is shown once. */
    async add(
      orgId: string,
      who: { name: string; email: string } & Access,
      byId: string,
    ): Promise<{ person: PersonRow; token: string; expiresAt: Date }> {
      return locked(orgId, async (tx) => {
        const known = await tx.query<{ id: string; active: boolean }>(
          `SELECT id, EXISTS (SELECT 1 FROM person_roles r WHERE r.person_id = p.id) AS active
             FROM people p WHERE lower(email) = $1`,
          [who.email],
        );
        const before = known.rows[0];
        if (before?.active) {
          throw new PeopleRefused("taken", "Someone already signs in with that email.");
        }
        // Someone who left and came back keeps their id, so the log still names them.
        const id = before?.id ?? idFrom(who.name, "p-");
        await tx.query(
          `INSERT INTO people (id, name, email) VALUES ($1, $2, $3)
           ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name`,
          [id, who.name, who.email],
        );
        await setAccess(tx, orgId, id, who);
        await keys.audit(
          { orgId, actorId: byId },
          "person.add",
          { person: id, roles: who.roles, teams: who.teams },
          tx,
        );
        const link = await keys.enrol({ id, orgId }, byId, tx);
        return { person: await find(orgId, id, tx), ...link };
      });
    },

    async change(orgId: string, id: string, access: Access, byId: string): Promise<PersonRow> {
      return locked(orgId, async (tx) => {
        const before = await find(orgId, id, tx);
        if (before.roles.includes("administrator") && !access.roles.includes("administrator")) {
          await keepAdministrator(tx, orgId, id);
        }
        await setAccess(tx, orgId, id, access);
        const given = added(access.roles, before.roles);
        const taken = added(before.roles, access.roles);
        const joined = added(access.teams, before.teams);
        const left = added(before.teams, access.teams);
        const who = { orgId, actorId: byId };
        if (given.length || taken.length) {
          await keys.audit(who, "person.roles", { person: id, given, taken }, tx);
        }
        if (joined.length || left.length) {
          await keys.audit(who, "person.teams", { person: id, joined, left }, tx);
        }
        return find(orgId, id, tx);
      });
    },

    /** Takes away everything they could do. Their name stays on what they did before. */
    async remove(orgId: string, id: string, byId: string): Promise<void> {
      await locked(orgId, async (tx) => {
        const before = await find(orgId, id, tx);
        if (before.roles.includes("administrator")) await keepAdministrator(tx, orgId, id);
        await setAccess(tx, orgId, id, { roles: [], teams: [] });
        await tx.query("DELETE FROM passkeys WHERE person_id = $1", [id]);
        await tx.query("DELETE FROM enrolments WHERE person_id = $1 AND used_at IS NULL", [id]);
        await keys.audit({ orgId, actorId: byId }, "person.remove", { person: id }, tx);
      });
    },

    /**
     * A new sign-in link, for a link that ran out or a lost device. Their old passkeys stop
     * working, so nobody can be given a way in as someone else without that person noticing.
     */
    async newLink(orgId: string, id: string, byId: string) {
      return locked(orgId, async (tx) => {
        await find(orgId, id, tx);
        await tx.query("DELETE FROM enrolments WHERE person_id = $1 AND used_at IS NULL", [id]);
        const gone = await tx.query("DELETE FROM passkeys WHERE person_id = $1 RETURNING id", [id]);
        // A lost device may still be signed in.
        await tx.query("UPDATE people SET sessions_from = now() WHERE id = $1", [id]);
        if (gone.rows.length) {
          const detail = { person: id, passkeys: gone.rows.length };
          await keys.audit({ orgId, actorId: byId }, "person.reset", detail, tx);
        }
        return keys.enrol({ id, orgId }, byId, tx);
      });
    },
  };
}

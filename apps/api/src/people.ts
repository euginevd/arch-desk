import { randomBytes } from "node:crypto";
import type { Db } from "./db.ts";
import { passkeyData } from "./passkeys.ts";
import { type Role, ROLES, type Specialty } from "./roles.ts";

// Who can use the workspace, their roles and their project teams. Every change is logged in the
// same transaction that makes it.

export interface PersonRow {
  id: string;
  name: string;
  email: string;
  roles: Role[];
  specialties: Specialty[];
  /** The ids of their project teams. */
  teams: string[];
  /** They can sign in: they've added a passkey, or used their work login. */
  joined: boolean;
  /** Their roles come from their work login. Else, an administrator set them here. */
  workLogin: boolean;
  /** Their newest entry in the audit log, a sign-in included. Null: they have none. */
  lastActive: string | null;
  /** Not active for AWAY_DAYS, counted from when they were added if they never were. */
  away: boolean;
}

/** After this long without a sign-in or anything else, someone may not need their access. */
export const AWAY_DAYS = 90;

/** What the provider said about someone who just signed in there. */
export interface WorkArrival {
  tenant: string;
  subject: string;
  name: string;
  email: string;
  username: string | null;
  roles: Role[];
}

export interface TeamRow {
  id: string;
  name: string;
  /** Who gets its designs first. Null: nobody, or they can't review any more. */
  reviewer: string | null;
}

export interface Access {
  roles: Role[];
  teams: string[];
  /** Left out, they stay as they are. */
  specialties?: Specialty[];
}

export type Refusal =
  | "missing"
  | "last-administrator"
  | "taken"
  | "no-team"
  | "team-exists"
  | "not-a-reviewer"
  | "work-login"
  | "own-roles"
  // Only from a work login.
  | "no-role"
  | "email-taken"
  | "link-used"
  | "already-linked";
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

/** SQL for whether a person holds a reviewer role in workspace $1, given what holds their id. */
const canReview = (person: string) =>
  `EXISTS (SELECT 1 FROM person_roles r WHERE r.person_id = ${person} AND r.org_id = $1
            AND r.role IN ('named_architect', 'lead_reviewer'))`;

/** Marks a change in the log that came from the provider, and that nobody here made. */
const FROM_WORK = "work-login";

const added = <T extends string>(now: readonly T[], before: readonly T[]): T[] =>
  now.filter((each) => !before.includes(each));

export function people(db: Db) {
  const keys = passkeyData(db);

  async function list(orgId: string, id?: string, from: Db = db): Promise<PersonRow[]> {
    const { rows } = await from.query<PersonRow>(
      `SELECT p.id, p.name, p.email,
              jsonb_agg(r.role ORDER BY r.created_at, r.role) AS roles,
              (SELECT coalesce(jsonb_agg(s.specialty ORDER BY s.specialty), '[]')
                 FROM person_specialties s
                WHERE s.person_id = p.id AND s.org_id = $1) AS specialties,
              (SELECT coalesce(jsonb_agg(t.id ORDER BY t.name), '[]')
                 FROM project_team_members m JOIN project_teams t ON t.id = m.team_id
                WHERE m.person_id = p.id AND t.org_id = $1) AS teams,
              (w.person_id IS NOT NULL
                OR EXISTS (SELECT 1 FROM passkeys k WHERE k.person_id = p.id)) AS joined,
              w.person_id IS NOT NULL AS "workLogin",
              to_char(seen.at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS "lastActive",
              GREATEST(seen.at, p.created_at) < now() - $3 * interval '1 day' AS away
         FROM people p JOIN person_roles r ON r.person_id = p.id AND r.org_id = $1
         LEFT JOIN work_logins w ON w.person_id = p.id
         LEFT JOIN LATERAL (SELECT max(l.at) AS at FROM audit_log l
                             WHERE l.actor_id = p.id AND l.org_id = $1) seen ON true
        WHERE $2::text IS NULL OR p.id = $2
        GROUP BY p.id, w.person_id, seen.at 
        ORDER BY max(array_position($4::text[], r.role)), count(*), p.name, p.id`,
      // In the order work goes through them, first portal to last. Someone with several goes by their last.
      [orgId, id ?? null, AWAY_DAYS, ROLES],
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

  /**
   * There's always an admin who uses a passkey. One who uses a work login doesn't count:
   * the provider can be down, or take the role away. With `joined`, the other one has to have added
   * their passkey, and not only been sent a link.
   */
  async function keepAdministrator(tx: Db, orgId: string, without: string, joined = false) {
    const { rows } = await tx.query<{ passkey: boolean }>(
      `SELECT NOT EXISTS (SELECT 1 FROM work_logins w WHERE w.person_id = r.person_id)
              AND (NOT $3 OR EXISTS (SELECT 1 FROM passkeys k WHERE k.person_id = r.person_id))
              AS passkey
         FROM person_roles r
        WHERE r.org_id = $1 AND r.role = 'administrator' AND r.person_id <> $2`,
      [orgId, without, joined],
    );
    if (rows.some((row) => row.passkey)) return;
    throw new PeopleRefused(
      "last-administrator",
      rows.length
        ? "They're the only admin with a passkey. Add another one first, so nobody is locked out."
        : "They're the only admin. Make someone else one first.",
    );
  }

  const usesWorkLogin = (person: PersonRow) => {
    if (!person.workLogin) return;
    throw new PeopleRefused(
      "work-login",
      `${person.name} signs in with their work login. To move them to a passkey, remove them and add them again.`,
    );
  };

  /** An admin could make themselves a reviewer and sign, so someone else has to change theirs. */
  const notTheirOwn = (id: string, byId: string) => {
    if (id !== byId) return;
    throw new PeopleRefused(
      "own-roles",
      "You can't change your own roles or remove yourself. Ask another admin.",
    );
  };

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
    // Only a reviewer has one, so it goes with the role.
    const reviews = access.roles.some((r) => r === "named_architect" || r === "lead_reviewer");
    const special = reviews ? access.specialties : [];
    if (!special) return;
    await tx.query(
      `DELETE FROM person_specialties
        WHERE person_id = $1 AND org_id = $2 AND specialty <> ALL($3::text[])`,
      [id, orgId, special],
    );
    await tx.query(
      `INSERT INTO person_specialties (person_id, org_id, specialty)
       SELECT $1, $2, unnest($3::text[]) ON CONFLICT DO NOTHING`,
      [id, orgId, special],
    );
  }

  const saveWorkLogin = (tx: Db, id: string, who: WorkArrival) =>
    tx.query("INSERT INTO work_logins (tenant, subject, person_id) VALUES ($1, $2, $3)", [
      who.tenant,
      who.subject,
      id,
    ]);

  /** Moves a person who's already here from passkeys to their work login. */
  async function link(tx: Db, orgId: string, who: WorkArrival, enrolmentId: string) {
    const spent = await tx.query<{ person_id: string }>(
      `UPDATE enrolments SET used_at = now()
        WHERE id = $1 AND used_at IS NULL AND expires_at > now() RETURNING person_id`,
      [enrolmentId],
    );
    const id = spent.rows[0]?.person_id;
    if (!id) throw new PeopleRefused("link-used", "This link has expired or has been used.");
    const before = await find(orgId, id, tx);
    if (before.roles.includes("administrator")) await keepAdministrator(tx, orgId, id, true);
    // A passkey would keep working after their employer turned their account off.
    const gone = await tx.query("DELETE FROM passkeys WHERE person_id = $1 RETURNING id", [id]);
    await tx.query("DELETE FROM enrolments WHERE person_id = $1 AND used_at IS NULL", [id]);
    await saveWorkLogin(tx, id, who);
    const detail = { person: id, passkeys: gone.rows.length };
    await keys.audit({ orgId, actorId: id }, "person.link", detail, tx);
    return id;
  }

  async function arriveNew(tx: Db, orgId: string, who: WorkArrival) {
    const id = idFrom(who.name, "p-");
    const { rows } = await tx.query(
      `INSERT INTO people (id, name, email)
       SELECT $1, $2, $3 WHERE NOT EXISTS (SELECT 1 FROM people WHERE lower(email) = $3)
       RETURNING id`,
      [id, who.name, who.email],
    );
    if (!rows.length) throw new PeopleRefused("email-taken", "Someone here has that email.");
    await saveWorkLogin(tx, id, who);
    await keys.audit({ orgId, actorId: null }, "person.add", { person: id, from: FROM_WORK }, tx);
    return id;
  }

  /** Their name, email and roles, as the provider has them now. */
  async function followProvider(tx: Db, orgId: string, id: string, who: WorkArrival) {
    await tx.query(
      "UPDATE work_logins SET last_used_at = now(), username = $2 WHERE person_id = $1",
      [id, who.username],
    );
    await tx.query("UPDATE people SET name = $2 WHERE id = $1", [id, who.name]);
    // If someone else has the new email, they keep the old one. It's only for show.
    await tx.query(
      `UPDATE people SET email = $2 WHERE id = $1
        AND NOT EXISTS (SELECT 1 FROM people o WHERE lower(o.email) = $2 AND o.id <> $1)`,
      [id, who.email],
    );
    // Nobody, when they were removed here. The provider can give them their roles back.
    const [before] = await list(orgId, id, tx);
    const roles = before?.roles ?? [];
    // Which project teams they're on is set here. It goes with the role that needs it.
    const teams = who.roles.includes("project_team") ? (before?.teams ?? []) : [];
    await setAccess(tx, orgId, id, { roles: who.roles, teams });
    const given = added(who.roles, roles);
    const taken = added(roles, who.roles);
    if (given.length || taken.length) {
      const detail = { person: id, given, taken, from: FROM_WORK };
      await keys.audit({ orgId, actorId: null }, "person.roles", detail, tx);
    }
    const left = added(before?.teams ?? [], teams);
    if (left.length) {
      await keys.audit(
        { orgId, actorId: null },
        "person.teams",
        { person: id, joined: [], left },
        tx,
      );
    }
  }

  return {
    list,

    async teams(orgId: string): Promise<TeamRow[]> {
      const { rows } = await db.query<TeamRow>(
        `SELECT t.id, t.name,
                (SELECT t.architect_id
                  WHERE ${canReview("architect_id")}) AS reviewer
           FROM project_teams t WHERE t.org_id = $1 ORDER BY t.name`,
        [orgId],
      );
      return rows;
    },

    /** Picks who gets a team's designs first, or nobody. Any other reviewer can still decide them. */
    async setReviewer(orgId: string, teamId: string, reviewer: string | null, byId: string) {
      await locked(orgId, async (tx) => {
        const { rows } = await tx.query<{ now: string | null; can: boolean }>(
          `SELECT architect_id AS now, ${canReview("$3::text")} AS can
             FROM project_teams WHERE org_id = $1 AND id = $2`,
          [orgId, teamId, reviewer],
        );
        const [team] = rows;
        if (!team) throw new PeopleRefused("no-team", "No such project team.");
        if (reviewer && !team.can) {
          throw new PeopleRefused("not-a-reviewer", "Pick someone with a reviewer role.");
        }
        if (team.now === reviewer) return;
        await tx.query("UPDATE project_teams SET architect_id = $3 WHERE org_id = $1 AND id = $2", [
          orgId,
          teamId,
          reviewer,
        ]);
        await keys.audit(
          { orgId, actorId: byId },
          "team.reviewer",
          { team: teamId, from: team.now, to: reviewer },
          tx,
        );
      });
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
        // Whoever is added here uses a passkey, whatever they used before they left.
        await tx.query("DELETE FROM work_logins WHERE person_id = $1", [id]);
        const link = await keys.enrol({ id, orgId }, byId, tx);
        return { person: await find(orgId, id, tx), ...link };
      });
    },

    async change(orgId: string, id: string, access: Access, byId: string): Promise<PersonRow> {
      return locked(orgId, async (tx) => {
        const before = await find(orgId, id, tx);
        const special = access.specialties ?? before.specialties;
        const changed =
          special.length !== before.specialties.length ||
          special.some((each) => !before.specialties.includes(each));
        const same =
          added(access.roles, before.roles).length + added(before.roles, access.roles).length === 0;
        if (before.workLogin && !same) {
          throw new PeopleRefused(
            "work-login",
            `${before.name}'s roles come from their work login. Change them in your organisation's directory.`,
          );
        }
        if (before.roles.includes("administrator") && !access.roles.includes("administrator")) {
          await keepAdministrator(tx, orgId, id);
        }
        if (!same || changed) notTheirOwn(id, byId);
        await setAccess(tx, orgId, id, access);
        const given = added(access.roles, before.roles);
        const taken = added(before.roles, access.roles);
        const joined = added(access.teams, before.teams);
        const left = added(before.teams, access.teams);
        const who = { orgId, actorId: byId };
        if (given.length || taken.length) {
          await keys.audit(who, "person.roles", { person: id, given, taken }, tx);
        }
        if (changed) {
          await keys.audit(who, "person.specialties", { person: id, now: special }, tx);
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
        notTheirOwn(id, byId);
        await setAccess(tx, orgId, id, { roles: [], teams: [] });
        await tx.query("DELETE FROM passkeys WHERE person_id = $1", [id]);
        await tx.query("DELETE FROM enrolments WHERE person_id = $1 AND used_at IS NULL", [id]);
        await keys.audit({ orgId, actorId: byId }, "person.remove", { person: id }, tx);
      });
    },

    /**
     * Someone the provider just vouched for. Their roles become the ones it gave, so a change there
     * counts from now. It never matches a person by email: someone already here has to come through
     * their own one-time link, which ties the two together for good.
     *
     * Answers null when they have no role. If they had one, it's gone.
     */
    async arrive(
      orgId: string,
      who: WorkArrival,
      enrolmentId: string | null,
    ): Promise<string | null> {
      return locked(orgId, async (tx) => {
        const { rows } = await tx.query<{ person_id: string }>(
          "SELECT person_id FROM work_logins WHERE tenant = $1 AND subject = $2",
          [who.tenant, who.subject],
        );
        let id = rows[0]?.person_id ?? null;
        if (enrolmentId) {
          if (id) throw new PeopleRefused("already-linked", "That work login is in use here.");
          if (!who.roles.length) return null;
          id = await link(tx, orgId, who, enrolmentId);
        }
        if (!id) {
          if (!who.roles.length) return null;
          id = await arriveNew(tx, orgId, who);
        }
        await followProvider(tx, orgId, id, who);
        return who.roles.length ? id : null;
      });
    },

    /**
     * A new sign-in link, for a link that ran out or a lost device. Their old passkeys stop
     * working, so nobody can be given a way in as someone else without that person noticing.
     */
    async newLink(orgId: string, id: string, byId: string) {
      return locked(orgId, async (tx) => {
        usesWorkLogin(await find(orgId, id, tx));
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

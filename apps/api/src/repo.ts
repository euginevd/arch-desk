import type { Membership, Org, OrgRole, Person } from "./accounts.js";
import { type Feature, FEATURES } from "./catalogue.js";
import type { Db } from "./db.js";

// Every read and write the routes make, in one place. Queries are parameterised.
export interface FlagChange {
  at: string;
  by: string;
  orgId: string;
  feature: Feature;
  on: boolean;
  reason: string;
}

const isFeature = (value: string): value is Feature => FEATURES.some((each) => each === value);

export function repo(db: Db) {
  async function features(orgId: string): Promise<Feature[]> {
    const { rows } = await db.query<{ feature: string }>(
      "SELECT feature FROM org_features WHERE org_id = $1",
      [orgId],
    );
    const on = new Set(rows.map((row) => row.feature));
    // In the catalogue's order, so the nav doesn't reshuffle after a change.
    return FEATURES.filter((feature) => on.has(feature));
  }

  return {
    async person(id: string): Promise<Person | null> {
      const people = await db.query<{
        id: string;
        name: string;
        email: string;
        architect: boolean;
      }>("SELECT id, name, email, architect FROM people WHERE id = $1", [id]);
      const person = people.rows[0];
      if (!person) return null;
      const memberships = await db.query<{ org_id: string; org_name: string; role: OrgRole }>(
        `SELECT m.org_id, o.name AS org_name, m.role
           FROM memberships m JOIN organisations o ON o.id = m.org_id
          WHERE m.person_id = $1
          ORDER BY (m.role = 'customer_admin') DESC, o.name`,
        [id],
      );
      return {
        ...person,
        memberships: memberships.rows.map((row): Membership => ({
          orgId: row.org_id,
          orgName: row.org_name,
          role: row.role,
        })),
      };
    },

    async org(id: string): Promise<Org | null> {
      const { rows } = await db.query<{ id: string; name: string }>(
        "SELECT id, name FROM organisations WHERE id = $1",
        [id],
      );
      const org = rows[0];
      return org ? { ...org, features: await features(org.id) } : null;
    },

    async orgs(): Promise<Org[]> {
      const { rows } = await db.query<{ id: string; name: string }>(
        "SELECT id, name FROM organisations ORDER BY name",
      );
      return Promise.all(rows.map(async (org) => ({ ...org, features: await features(org.id) })));
    },

    features,

    /** Switches a module and logs who, when and why, in one transaction. */
    async setFeature(change: {
      orgId: string;
      feature: Feature;
      on: boolean;
      reason: string;
      byId: string;
    }): Promise<FlagChange> {
      return db.transaction(async (tx) => {
        if (change.on) {
          await tx.query(
            "INSERT INTO org_features (org_id, feature) VALUES ($1, $2) ON CONFLICT DO NOTHING",
            [change.orgId, change.feature],
          );
        } else {
          await tx.query("DELETE FROM org_features WHERE org_id = $1 AND feature = $2", [
            change.orgId,
            change.feature,
          ]);
        }
        const { rows } = await tx.query<{ at: Date; by: string }>(
          `INSERT INTO audit_log (actor_id, org_id, action, detail)
           VALUES ($1, $2, 'module.switch', $3::jsonb)
           RETURNING at, (SELECT name FROM people WHERE id = $1) AS by`,
          [
            change.byId,
            change.orgId,
            JSON.stringify({ feature: change.feature, on: change.on, reason: change.reason }),
          ],
        );
        const row = rows[0];
        if (!row) throw new Error("The audit log didn't take the change");
        return {
          at: new Date(row.at).toISOString(),
          by: row.by,
          orgId: change.orgId,
          feature: change.feature,
          on: change.on,
          reason: change.reason,
        };
      });
    },

    async changes(limit = 50): Promise<FlagChange[]> {
      const { rows } = await db.query<{
        at: Date;
        by: string | null;
        org_id: string;
        detail: { feature: string; on: boolean; reason: string };
      }>(
        `SELECT l.at, p.name AS by, l.org_id, l.detail
           FROM audit_log l LEFT JOIN people p ON p.id = l.actor_id
          WHERE l.action = 'module.switch'
          ORDER BY l.id DESC
          LIMIT $1`,
        [limit],
      );
      return rows.flatMap((row) =>
        isFeature(row.detail.feature)
          ? [
              {
                at: new Date(row.at).toISOString(),
                by: row.by ?? "Someone removed",
                orgId: row.org_id,
                feature: row.detail.feature,
                on: row.detail.on,
                reason: row.detail.reason,
              },
            ]
          : [],
      );
    },
  };
}

export type Repo = ReturnType<typeof repo>;

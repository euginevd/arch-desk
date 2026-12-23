import { randomBytes } from "node:crypto";
import { isProfileId, PROFILES, type ProfileId } from "@arch-desk/assurance";
import type { Db } from "./db.ts";

// AI systems and their sources: the repository and the test endpoint. Reads never return the
// endpoint's token, sealed or not: only the runner opens it (sealedToken), just before a test.

export interface SystemRepo {
  fullName: string;
  ref: string;
  connectedAt: string | null;
}

export interface SystemEndpoint {
  baseUrl: string;
  profile: string;
  profileName: string | null;
  /** Always true: an endpoint is saved with its token. The token itself is never returned. */
  hasToken: true;
  status: "pending" | "approved";
  addedBy: string;
  addedAt: string;
  approvedBy: string | null;
  approvedAt: string | null;
}

export interface System {
  id: string;
  orgId: string;
  orgName: string;
  /** The signed design it was built from. Null for one added before go-live started from designs. */
  designId: string | null;
  name: string;
  description: string;
  repo: SystemRepo | null;
  endpoint: SystemEndpoint | null;
  activeReview: string | null;
}

interface Row {
  id: string;
  org_id: string;
  org_name: string;
  design_id: string | null;
  name: string;
  description: string;
  repo_full_name: string | null;
  repo_ref: string | null;
  repo_connected_at: Date | null;
  base_url: string | null;
  test_profile: string | null;
  status: "pending" | "approved" | null;
  added_by_name: string | null;
  added_at: Date | null;
  approved_by_name: string | null;
  approved_at: Date | null;
  active_review: string | null;
}

const iso = (value: Date | null) => (value ? new Date(value).toISOString() : null);

const SELECT = `
  SELECT s.id, s.org_id, o.name AS org_name, s.design_id, s.name, s.description,
         s.repo_full_name, s.repo_ref, s.repo_connected_at,
         e.base_url, e.test_profile, e.status, e.added_at, e.approved_at,
         adder.name AS added_by_name, approver.name AS approved_by_name,
         (SELECT r.id FROM reviews r
           WHERE r.system_id = s.id AND r.status IN ('queued', 'running') LIMIT 1) AS active_review
    FROM ai_systems s
    JOIN organisations o ON o.id = s.org_id
    LEFT JOIN system_endpoints e ON e.system_id = s.id
    LEFT JOIN people adder ON adder.id = e.added_by
    LEFT JOIN people approver ON approver.id = e.approved_by`;

const toSystem = (row: Row): System => ({
  id: row.id,
  orgId: row.org_id,
  orgName: row.org_name,
  designId: row.design_id,
  name: row.name,
  description: row.description,
  repo:
    row.repo_full_name && row.repo_ref
      ? {
          fullName: row.repo_full_name,
          ref: row.repo_ref,
          connectedAt: iso(row.repo_connected_at),
        }
      : null,
  endpoint:
    row.base_url && row.test_profile && row.status
      ? {
          baseUrl: row.base_url,
          profile: row.test_profile,
          profileName: isProfileId(row.test_profile) ? PROFILES[row.test_profile].name : null,
          hasToken: true,
          status: row.status,
          addedBy: row.added_by_name ?? "",
          addedAt: iso(row.added_at) ?? "",
          approvedBy: row.approved_by_name,
          approvedAt: iso(row.approved_at),
        }
      : null,
  activeReview: row.active_review,
});

/** A readable id from the name, with a random tail so two systems never clash. */
const newId = (name: string) => {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return `${slug || "system"}-${randomBytes(3).toString("hex")}`;
};

export function systems(db: Db) {
  const audit = (
    tx: Db,
    byId: string,
    orgId: string,
    action: string,
    detail: Record<string, unknown>,
  ) =>
    tx.query(
      "INSERT INTO audit_log (actor_id, org_id, action, detail) VALUES ($1, $2, $3, $4::jsonb)",
      [byId, orgId, action, JSON.stringify(detail)],
    );

  async function list(orgId?: string): Promise<System[]> {
    const { rows } = await db.query<Row>(
      `${SELECT} ${orgId ? "WHERE s.org_id = $1" : ""} ORDER BY o.name, s.name`,
      orgId ? [orgId] : [],
    );
    return rows.map(toSystem);
  }

  async function get(id: string): Promise<System | null> {
    const { rows } = await db.query<Row>(`${SELECT} WHERE s.id = $1`, [id]);
    const row = rows[0];
    return row ? toSystem(row) : null;
  }

  async function ofDesign(orgId: string, designId: string): Promise<System | null> {
    const { rows } = await db.query<Row>(`${SELECT} WHERE s.org_id = $1 AND s.design_id = $2`, [
      orgId,
      designId,
    ]);
    return rows[0] ? toSystem(rows[0]) : null;
  }

  return {
    list,
    get,

    ofDesign,

    /** The design's system. Made the first time, so connecting one is a single step. */
    async forDesign(
      design: { id: string; orgId: string; name: string },
      byId: string,
    ): Promise<System> {
      await db.transaction(async (tx) => {
        const { rows } = await tx.query<{ id: string }>(
          `INSERT INTO ai_systems (id, org_id, name, added_by, design_id)
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (design_id) WHERE design_id IS NOT NULL DO NOTHING RETURNING id`,
          [newId(design.name), design.orgId, design.name, byId, design.id],
        );
        const id = rows[0]?.id;
        if (id)
          await audit(tx, byId, design.orgId, "system.add", { system: id, design: design.id });
      });
      const system = await ofDesign(design.orgId, design.id);
      if (!system) throw new Error("The system wasn't saved");
      return system;
    },

    async connectRepo(
      system: System,
      repo: { fullName: string; ref: string; installationId: number; commit: string },
      byId: string,
    ): Promise<void> {
      await db.transaction(async (tx) => {
        await tx.query(
          `UPDATE ai_systems SET repo_full_name = $2, repo_ref = $3, repo_installation_id = $4,
                  repo_connected_by = $5, repo_connected_at = now()
            WHERE id = $1`,
          [system.id, repo.fullName, repo.ref, repo.installationId, byId],
        );
        await audit(tx, byId, system.orgId, "system.repo.connect", {
          system: system.id,
          repo: repo.fullName,
          ref: repo.ref,
          commit: repo.commit,
        });
      });
    },

    async removeRepo(system: System, byId: string): Promise<void> {
      await db.transaction(async (tx) => {
        await tx.query(
          `UPDATE ai_systems SET repo_full_name = NULL, repo_ref = NULL, repo_installation_id = NULL,
                  repo_connected_by = NULL, repo_connected_at = NULL
            WHERE id = $1`,
          [system.id],
        );
        await audit(tx, byId, system.orgId, "system.repo.remove", {
          system: system.id,
          repo: system.repo?.fullName ?? null,
        });
      });
    },

    /** Adds or changes the endpoint. Either way it waits for the architect's approval again. */
    async setEndpoint(
      system: System,
      endpoint: { baseUrl: string; profile: ProfileId; sealedToken: string },
      byId: string,
    ): Promise<void> {
      await db.transaction(async (tx) => {
        await tx.query(
          `INSERT INTO system_endpoints
             (system_id, org_id, base_url, test_profile, token_ciphertext, added_by)
           VALUES ($1, $2, $3, $4, $5, $6)
           ON CONFLICT (system_id) DO UPDATE
             SET base_url = EXCLUDED.base_url, test_profile = EXCLUDED.test_profile,
                 token_ciphertext = EXCLUDED.token_ciphertext, added_by = EXCLUDED.added_by,
                 added_at = now(), status = 'pending', approved_by = NULL, approved_at = NULL`,
          [system.id, system.orgId, endpoint.baseUrl, endpoint.profile, endpoint.sealedToken, byId],
        );
        // The token is never logged, sealed or not.
        await audit(tx, byId, system.orgId, "system.endpoint.set", {
          system: system.id,
          baseUrl: endpoint.baseUrl,
          profile: endpoint.profile,
        });
      });
    },

    async removeEndpoint(system: System, byId: string): Promise<void> {
      await db.transaction(async (tx) => {
        await tx.query("DELETE FROM system_endpoints WHERE system_id = $1", [system.id]);
        await audit(tx, byId, system.orgId, "system.endpoint.remove", {
          system: system.id,
          baseUrl: system.endpoint?.baseUrl ?? null,
        });
      });
    },

    async approveEndpoint(system: System, byId: string): Promise<void> {
      await db.transaction(async (tx) => {
        await tx.query(
          `UPDATE system_endpoints SET status = 'approved', approved_by = $2, approved_at = now()
            WHERE system_id = $1`,
          [system.id, byId],
        );
        await audit(tx, byId, system.orgId, "system.endpoint.approve", {
          system: system.id,
          baseUrl: system.endpoint?.baseUrl ?? null,
        });
      });
    },

    /** What a review reads, for the runner alone: the repo's installation and the sealed token. */
    async sources(id: string): Promise<{
      repo: { fullName: string; ref: string; installationId: number } | null;
      endpoint: {
        baseUrl: string;
        profile: string;
        sealedToken: string;
        approved: boolean;
      } | null;
    } | null> {
      const { rows } = await db.query<{
        repo_full_name: string | null;
        repo_ref: string | null;
        repo_installation_id: string | number | null;
        base_url: string | null;
        test_profile: string | null;
        token_ciphertext: string | null;
        status: string | null;
      }>(
        `SELECT s.repo_full_name, s.repo_ref, s.repo_installation_id,
                e.base_url, e.test_profile, e.token_ciphertext, e.status
           FROM ai_systems s LEFT JOIN system_endpoints e ON e.system_id = s.id
          WHERE s.id = $1`,
        [id],
      );
      const row = rows[0];
      if (!row) return null;
      return {
        repo:
          row.repo_full_name && row.repo_ref && row.repo_installation_id !== null
            ? {
                fullName: row.repo_full_name,
                ref: row.repo_ref,
                installationId: Number(row.repo_installation_id),
              }
            : null,
        endpoint:
          row.base_url && row.test_profile && row.token_ciphertext
            ? {
                baseUrl: row.base_url,
                profile: row.test_profile,
                sealedToken: row.token_ciphertext,
                approved: row.status === "approved",
              }
            : null,
      };
    },
  };
}

export type Systems = ReturnType<typeof systems>;

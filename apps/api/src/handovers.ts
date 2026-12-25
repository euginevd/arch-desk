import type { Db } from "./db.ts";
import { DesignRefused } from "./design-refused.ts";
import { emails } from "./emails.ts";
import type { Worker } from "./roles.ts";

// Who has a design: the reviewer it was last handed to, or else the one who looks after its team.
// Someone who can't review any more doesn't count. It says whose turn it is, and any reviewer who
// didn't submit the design can still decide it.

/** Joins the reviewer who has design `d`, of team `t`, as `a`. Their id and name are null for nobody. */
export const HAS_IT = `
  LEFT JOIN LATERAL (
    SELECT p.id, p.name
      FROM ((SELECT h.to_id AS id, 1 AS n FROM design_handovers h
              WHERE h.design_id = d.id ORDER BY h.id DESC LIMIT 1)
            UNION ALL SELECT t.architect_id, 2) one
      JOIN people p ON p.id = one.id
     WHERE EXISTS (SELECT 1 FROM person_roles r WHERE r.person_id = p.id AND r.org_id = d.org_id
                      AND r.role IN ('named_architect', 'lead_reviewer'))
     ORDER BY one.n LIMIT 1) a ON true`;

export interface Handover {
  /** null when no reviewer had it. */
  from: string | null;
  to: string;
  by: string;
  at: string;
}

export async function reviewerOf(
  db: Db,
  orgId: string,
  designId: string,
): Promise<{ id: string; name: string } | null> {
  const { rows } = await db.query<{ id: string | null; name: string | null }>(
    `SELECT a.id, a.name FROM designs d JOIN project_teams t ON t.id = d.team_id ${HAS_IT}
      WHERE d.org_id = $1 AND d.id = $2`,
    [orgId, designId],
  );
  const [row] = rows;
  return row?.id && row.name ? { id: row.id, name: row.name } : null;
}

/** A lead reviewer moves any design. A reviewer hands over their own, or one that nobody has. */
export const mayHand = ({ id, roles }: Pick<Worker, "id" | "roles">, has: string | null) =>
  roles.includes("lead_reviewer") ||
  (roles.includes("named_architect") && (has === null || has === id));

export function handovers(db: Db) {
  /** Reviewers who could decide it: not whoever has it now, and nobody who submitted it. */
  async function choices(orgId: string, designId: string, from: Db = db) {
    const has = await reviewerOf(from, orgId, designId);
    const { rows } = await from.query<{ id: string; name: string }>(
      `SELECT DISTINCT p.id, p.name FROM people p JOIN person_roles r ON r.person_id = p.id
        WHERE r.org_id = $1 AND r.role IN ('named_architect', 'lead_reviewer')
          AND p.id IS DISTINCT FROM $3
          AND NOT EXISTS (SELECT 1 FROM design_versions v
                           WHERE v.design_id = $2 AND v.submitted_by = p.id)
        ORDER BY p.name, p.id`,
      [orgId, designId, has?.id ?? null],
    );
    return rows;
  }

  return {
    choices: (orgId: string, designId: string) => choices(orgId, designId),

    /** Every time it changed hands, oldest first. */
    async list(orgId: string, designId: string): Promise<Handover[]> {
      const { rows } = await db.query<Omit<Handover, "at"> & { at: Date }>(
        `SELECT f.name AS from, o.name AS to, b.name AS by, h.handed_at AS at
           FROM design_handovers h
           LEFT JOIN people f ON f.id = h.from_id
           JOIN people o ON o.id = h.to_id
           JOIN people b ON b.id = h.by_id
          WHERE h.org_id = $1 AND h.design_id = $2 ORDER BY h.id`,
        [orgId, designId],
      );
      return rows.map((row) => ({ ...row, at: new Date(row.at).toISOString() }));
    },

    hand: (worker: Worker, designId: string, to: string): Promise<{ name: string }> =>
      db.transaction(async (tx) => {
        const { orgId, id: byId } = worker;
        // Held, so two people can't hand it over at once.
        const { rows } = await tx.query<{ status: string | null }>(
          `SELECT (SELECT r.status FROM design_reviews r WHERE r.design_id = d.id
                    ORDER BY r.design_version DESC LIMIT 1) AS status
             FROM designs d WHERE d.org_id = $1 AND d.id = $2 FOR UPDATE OF d`,
          [orgId, designId],
        );
        if (!rows[0]) throw new DesignRefused("missing", "No such design.");
        const has = await reviewerOf(tx, orgId, designId);
        if (!mayHand(worker, has?.id ?? null)) {
          throw new DesignRefused(
            "not-yours",
            `${has?.name ?? "Someone else"} has this design. They can hand it over, or a lead reviewer can.`,
          );
        }
        if (["signed", "rejected"].includes(rows[0].status ?? "")) {
          throw new DesignRefused(
            "decided",
            "This design is decided, so there's nothing to hand over.",
          );
        }
        const next = (await choices(orgId, designId, tx)).find((each) => each.id === to);
        if (!next) {
          throw new DesignRefused(
            "wrong",
            "Pick a reviewer who doesn't have it already and didn't submit it.",
          );
        }
        await tx.query(
          `INSERT INTO design_handovers (org_id, design_id, from_id, to_id, by_id)
           VALUES ($1, $2, $3, $4, $5)`,
          [orgId, designId, has?.id ?? null, to, byId],
        );
        await tx.query(
          `INSERT INTO audit_log (actor_id, org_id, action, detail)
           VALUES ($1, $2, 'design.hand-over', $3::jsonb)`,
          [byId, orgId, JSON.stringify({ design: designId, from: has?.id ?? null, to })],
        );
        await emails(tx).handedOver(orgId, designId, to, byId);
        return { name: next.name };
      }),
  };
}

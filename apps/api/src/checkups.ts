import { z } from "zod";
import type { Db } from "./db.ts";
import { DesignRefused } from "./designs.ts";
import { retiredOn, retirements } from "./retired.ts";
import type { Worker } from "./roles.ts";
import { today } from "./today.ts";
import { secret } from "./vault.ts";
import { Words } from "./work.ts";

// Every signed decision comes back to a lead reviewer on a date, who says whether it still holds. The
// signed record never changes: one that needs changing gets a new version of the design.

/** When a decision is first looked at again. */
export const CHECKUP_MONTHS = 12;
/** How soon it shows as coming up, in days. */
const SOON_DAYS = 30;

export const CheckupSchema = z.strictObject({
  holds: z.boolean(),
  note: Words(2000),
  nextOn: z.iso.date(),
});

export interface Checkup {
  decisionId: string;
  design: { id: string; name: string };
  team: string;
  signedBy: string;
  signedAt: string;
  dueOn: string;
  state: "due" | "soon" | "later";
  /** What was said last time. */
  last: { holds: boolean; note: string; by: string; at: string } | null;
}

const iso = (at: Date) => new Date(at).toISOString();

export function checkups(db: Db) {
  /** The ones to look at first come first. */
  async function list(orgId: string): Promise<Checkup[]> {
    const { rows } = await db.query<{
      id: string;
      design_id: string;
      design: string;
      team: string;
      signed_by: string;
      decided_at: Date;
      due_on: string;
      holds: boolean | null;
      note: string | null;
      by: string | null;
      at: Date | null;
    }>(
      `SELECT r.id, d.id AS design_id, d.name AS design, t.name AS team, p.name AS signed_by,
              r.decided_at, k.holds, k.note, k.at, b.name AS by,
              coalesce(k.next_on, (r.decided_at AT TIME ZONE 'Australia/Sydney')::date
                                    + interval '${String(CHECKUP_MONTHS)} months')::date::text AS due_on
         FROM decision_records r
         JOIN designs d ON d.id = r.design_id
         JOIN project_teams t ON t.id = d.team_id
         JOIN people p ON p.id = r.decided_by
         LEFT JOIN LATERAL (SELECT * FROM decision_checkups c WHERE c.decision_id = r.id
                             ORDER BY c.id DESC LIMIT 1) k ON true
         LEFT JOIN people b ON b.id = k.by_id
        WHERE r.org_id = $1 AND r.kind = 'design' AND r.status = 'signed'
        ORDER BY due_on, r.id`,
      [orgId],
    );
    const [now, soon] = [today(), today(SOON_DAYS)];
    // Nobody checks a decision again once what it was about is switched off, or how it was.
    const retiring = (await retirements(db, orgId)).filter(({ on }) => on !== null);
    const off = retiredOn(
      retiring,
      rows.map((row) => ({ code: row.design_id, name: row.design })),
    );
    const left = rows.filter(
      (row) => !off.has(row.design_id) && !retiring.some(({ design }) => design === row.design_id),
    );
    return left.map((row) => ({
      decisionId: row.id,
      design: { id: row.design_id, name: row.design },
      ...{ team: row.team, signedBy: row.signed_by, signedAt: iso(row.decided_at) },
      dueOn: row.due_on,
      state: row.due_on <= now ? "due" : row.due_on <= soon ? "soon" : "later",
      last:
        row.by && row.at && row.note !== null
          ? { holds: row.holds ?? true, note: row.note, by: row.by, at: iso(row.at) }
          : null,
    }));
  }

  return {
    list,

    async say(
      worker: Worker,
      decision: string,
      { holds, note, nextOn }: z.infer<typeof CheckupSchema>,
    ): Promise<void> {
      if (nextOn <= today()) throw new DesignRefused("wrong", "Pick a day after today.");
      await db.transaction(async (tx) => {
        const { rows } = await tx.query<{ status: string }>(
          `SELECT status FROM decision_records
            WHERE id = $1 AND org_id = $2 AND kind = 'design' FOR UPDATE`,
          [decision, worker.orgId],
        );
        if (!rows[0]) throw new DesignRefused("missing", "No such decision.");
        if (rows[0].status !== "signed") {
          throw new DesignRefused("not-ready", "Only a signed decision is checked again.");
        }
        await tx.query(
          `INSERT INTO decision_checkups (decision_id, org_id, holds, note, next_on, by_id)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [decision, worker.orgId, holds, secret(note), nextOn, worker.id],
        );
        await tx.query(
          `INSERT INTO audit_log (actor_id, org_id, action, detail)
           VALUES ($1, $2, 'decision.checkup', $3::jsonb)`,
          [worker.id, worker.orgId, JSON.stringify({ decision, holds, nextOn })],
        );
      });
    },
  };
}

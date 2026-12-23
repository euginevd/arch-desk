import type { ModelChoice } from "@arch-desk/engine";
import { z } from "zod";
import type { Db } from "./db.ts";

const ChoiceSchema = z.strictObject({
  all: z.string().optional(),
  agents: z.record(z.string(), z.string()).optional(),
});

/** The model an organisation picked. Empty means each agent runs on the one in its own file. */
export async function modelChoice(db: Db, orgId: string): Promise<ModelChoice> {
  const { rows } = await db.query<{ choice: unknown }>(
    "SELECT choice FROM model_choices WHERE org_id = $1",
    [orgId],
  );
  return rows[0] ? ChoiceSchema.parse(rows[0].choice) : {};
}

/** Who picked it and when, or null while each agent runs on its own file's model. */
export async function chosenBy(db: Db, orgId: string): Promise<{ by: string; at: string } | null> {
  const { rows } = await db.query<{ by: string; at: Date }>(
    `SELECT p.name AS by, m.set_at AS at FROM model_choices m JOIN people p ON p.id = m.set_by
      WHERE m.org_id = $1 AND m.choice <> '{}'::jsonb`,
    [orgId],
  );
  return rows[0] ? { by: rows[0].by, at: new Date(rows[0].at).toISOString() } : null;
}

export async function chooseModel(
  db: Db,
  orgId: string,
  choice: ModelChoice,
  byId: string,
): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.query(
      `INSERT INTO model_choices (org_id, choice, set_by) VALUES ($1, $2::jsonb, $3)
       ON CONFLICT (org_id) DO UPDATE
         SET choice = EXCLUDED.choice, set_by = EXCLUDED.set_by, set_at = now()`,
      [orgId, JSON.stringify(ChoiceSchema.parse(choice)), byId],
    );
    await tx.query(
      "INSERT INTO audit_log (actor_id, org_id, action, detail) VALUES ($1, $2, 'models.choose', $3::jsonb)",
      [byId, orgId, JSON.stringify(choice)],
    );
  });
}

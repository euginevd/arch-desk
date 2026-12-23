import type { Db } from "./db.ts";
import type { Worker } from "./roles.ts";

/** What an architect wrote on one of this person's teams' designs, that they haven't read. */
export interface Unread {
  id: string;
  design: { id: string; name: string };
  by: string;
  words: string;
  finding: string | null;
  at: string;
}

/** The most Home and the menu are told about. */
const MOST = 50;

/** Newest first. Opening the conversation on the design is what reads them (conversation.ts). */
export async function unreadFrom(
  db: Db,
  { orgId, id: me, teams }: Pick<Worker, "orgId" | "id" | "teams">,
): Promise<Unread[]> {
  const { rows } = await db.query<{
    id: string;
    design_id: string;
    name: string;
    by: string;
    words: string;
    finding_id: string | null;
    written_at: Date;
  }>(
    `SELECT m.id, m.design_id, d.name, p.name AS by, m.words, m.finding_id, m.written_at
       FROM design_messages m
       JOIN designs d ON d.id = m.design_id
       JOIN people p ON p.id = m.written_by
      WHERE m.org_id = $1 AND d.team_id = ANY($2::text[]) AND m.side = 'architect'
        AND m.written_by <> $3
        AND NOT EXISTS (SELECT 1 FROM message_reads s
                         WHERE s.person_id = $3 AND s.message_id = m.id)
      ORDER BY m.n DESC LIMIT $4`,
    [orgId, teams.map((team) => team.id), me, MOST],
  );
  return rows.map((row) => ({
    id: row.id,
    design: { id: row.design_id, name: row.name },
    by: row.by,
    words: row.words,
    finding: row.finding_id,
    at: new Date(row.written_at).toISOString(),
  }));
}

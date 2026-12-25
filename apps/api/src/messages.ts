import { comments } from "./comments.ts";
import type { Db } from "./db.ts";
import type { Worker } from "./roles.ts";

/** What an architect wrote on one of this person's teams' designs, that they haven't read. */
export interface Unread {
  id: string;
  design: { id: string; name: string };
  by: string;
  words: string;
  finding: string | null;
  /** The comment it's in, when it's on words in the design. */
  comment: string | null;
  at: string;
}

/** The most Home and the menu are told about. */
const MOST = 50;

/** Newest first. Opening the conversation, or the comment, is what reads them. */
export async function unreadFrom(
  db: Db,
  who: Pick<Worker, "orgId" | "id" | "teams" | "features">,
): Promise<Unread[]> {
  const { orgId, id: me, teams } = who;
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
  const wrote = rows.map((row): Unread => ({
    id: row.id,
    design: { id: row.design_id, name: row.name },
    by: row.by,
    words: row.words,
    finding: row.finding_id,
    comment: null,
    at: new Date(row.written_at).toISOString(),
  }));
  const said = (who.features.includes("comments") ? await comments(db).unread(who, MOST) : []).map(
    ({ id, design, by, words, comment, at }): Unread => ({
      ...{ id, design, by, words, finding: null, comment, at },
    }),
  );
  return [...wrote, ...said].sort((a, b) => b.at.localeCompare(a.at)).slice(0, MOST);
}

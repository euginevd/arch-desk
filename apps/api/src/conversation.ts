import { FindingSchema } from "@arch-desk/schemas";
import type { Db } from "./db.ts";
import { DesignRefused } from "./designs.ts";
import { emails } from "./emails.ts";
import type { Worker } from "./roles.ts";
import { secret } from "./vault.ts";

// What a reviewer and a project team write to each other on a design. It's only for people:
// no agent or model is ever given it, and it changes neither a finding nor a decision. A message is
// never edited, and goes when the organisation's limit on keeping designs says so (retention.ts).

export type Side = "team" | "architect";

/** The most one message can hold, and the most a page shows. */
export const MESSAGE_LENGTH = 2000;
const MOST = 500;

export interface Said {
  id: string;
  by: string;
  side: Side;
  /** The person looking wrote it. */
  mine: boolean;
  /** The person looking hasn't read it. Never true of their own. */
  unread: boolean;
  words: string;
  at: string;
  /** The finding it's about, and the design's version that has it. */
  finding: { id: string; title: string; version: number } | null;
}

/** A team's message that no reviewer has answered. */
export interface TeamAsks {
  /** The newest one. */
  id: string;
  design: { id: string; name: string };
  team: string;
  by: string;
  words: string;
  finding: string | null;
  /** The comment it's in, when it's on words in the design (comments.ts). */
  comment: string | null;
  at: string;
}

interface SaidRow {
  id: string;
  by: string;
  side: Side;
  mine: boolean;
  read: boolean;
  words: string;
  written_at: Date;
  finding: unknown;
  version: number | null;
}

const iso = (value: Date | string) => new Date(value).toISOString();
const toSaid = (row: SaidRow): Said => {
  const finding = row.finding ? FindingSchema.parse(row.finding) : null;
  return {
    id: row.id,
    by: row.by,
    side: row.side,
    mine: row.mine,
    unread: !row.mine && !row.read,
    words: row.words,
    at: iso(row.written_at),
    finding: finding && { id: finding.id, title: finding.title, version: row.version ?? 1 },
  };
};

/** $1 is the organisation, and $2 the person looking. */
const SAID = `
  SELECT m.id, m.n, p.name AS by, m.side, m.written_by = $2 AS mine, m.words, m.written_at,
         f.body AS finding, r.design_version AS version,
         EXISTS (SELECT 1 FROM message_reads s
                  WHERE s.person_id = $2 AND s.message_id = m.id) AS read
    FROM design_messages m
    JOIN people p ON p.id = m.written_by
    LEFT JOIN design_findings f ON f.review_id = m.review_id AND f.id = m.finding_id
    LEFT JOIN design_reviews r ON r.id = m.review_id
   WHERE m.org_id = $1`;

export function conversation(db: Db) {
  return {
    /** Everything written on a design, oldest first. The caller has checked they may open it. */
    async list({ orgId, id }: Pick<Worker, "orgId" | "id">, designId: string): Promise<Said[]> {
      const { rows } = await db.query<SaidRow>(
        `SELECT * FROM (${SAID} AND m.design_id = $3 ORDER BY m.n DESC LIMIT $4) newest ORDER BY n`,
        [orgId, id, designId, MOST],
      );
      return rows.map(toSaid);
    },

    /** Saves one. Someone on the design's own team writes for the team, whatever else they are. */
    write: (
      { orgId, id: byId, teams }: Pick<Worker, "orgId" | "id" | "teams">,
      designId: string,
      input: { words: string; about: { review: string; finding: string } | null },
    ): Promise<Said> =>
      db.transaction(async (tx) => {
        const { rows: found } = await tx.query<{ team_id: string; known: boolean }>(
          `SELECT d.team_id, EXISTS (
                    SELECT 1 FROM design_reviews r JOIN design_findings f ON f.review_id = r.id
                     WHERE r.design_id = d.id AND r.id = $3 AND f.id = $4) AS known
             FROM designs d WHERE d.org_id = $1 AND d.id = $2`,
          [orgId, designId, input.about?.review ?? null, input.about?.finding ?? null],
        );
        const design = found[0];
        if (!design) throw new DesignRefused("missing", "No such design.");
        if (input.about && !design.known) throw new DesignRefused("missing", "No such finding.");
        const side: Side = teams.some((own) => own.id === design.team_id) ? "team" : "architect";
        const { rows: saved } = await tx.query<{ id: string }>(
          `INSERT INTO design_messages
             (org_id, design_id, review_id, finding_id, side, words, written_by)
           VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
          [
            ...[orgId, designId, input.about?.review ?? null, input.about?.finding ?? null, side],
            ...[secret(input.words), byId],
          ],
        );
        const id = saved[0]?.id ?? "";
        await tx.query(
          `INSERT INTO audit_log (actor_id, org_id, action, detail)
           VALUES ($1, $2, 'design.message', $3::jsonb)`,
          [byId, orgId, JSON.stringify({ design: designId, message: id, ...input.about })],
        );
        await emails(tx).message(orgId, designId, side, byId);
        const { rows } = await tx.query<SaidRow>(`${SAID} AND m.id = $3`, [orgId, byId, id]);
        if (!rows[0]) throw new Error("The message wasn't saved");
        return toSaid(rows[0]);
      }),

    /** This person has read everything on the design up to this one. */
    async read(
      { orgId, id }: Pick<Worker, "orgId" | "id">,
      designId: string,
      upTo: string,
    ): Promise<void> {
      await db.query(
        `INSERT INTO message_reads (person_id, message_id)
         SELECT $2, m.id FROM design_messages m
          WHERE m.org_id = $1 AND m.design_id = $3 AND m.written_by <> $2
            AND m.n <= (SELECT n FROM design_messages WHERE id = $4 AND design_id = $3)
         ON CONFLICT DO NOTHING`,
        [orgId, id, designId, upTo],
      );
    },

    /**
     * Teams waiting on a reviewer, oldest first: the last message on the design is the team's. An
     * answer takes it off every reviewer's list, and opening it takes it off this one's.
     */
    async waiting({
      orgId,
      id,
      teams,
    }: Pick<Worker, "orgId" | "id" | "teams">): Promise<TeamAsks[]> {
      const { rows } = await db.query<{
        id: string;
        design_id: string;
        name: string;
        team: string;
        by: string;
        words: string;
        finding_id: string | null;
        written_at: Date;
      }>(
        `SELECT m.id, m.design_id, d.name, t.name AS team, p.name AS by, m.words, m.finding_id,
                m.written_at
           FROM (SELECT DISTINCT ON (design_id) * FROM design_messages
                  WHERE org_id = $1 ORDER BY design_id, n DESC) m
           JOIN designs d ON d.id = m.design_id
           JOIN project_teams t ON t.id = d.team_id
           JOIN people p ON p.id = m.written_by
          WHERE m.side = 'team' AND NOT d.team_id = ANY($3::text[])
            AND NOT EXISTS (SELECT 1 FROM message_reads s
                             WHERE s.person_id = $2 AND s.message_id = m.id)
          ORDER BY m.n`,
        [orgId, id, teams.map((team) => team.id)],
      );
      return rows.map((row) => ({
        id: row.id,
        design: { id: row.design_id, name: row.name },
        team: row.team,
        by: row.by,
        words: row.words,
        finding: row.finding_id,
        comment: null,
        at: iso(row.written_at),
      }));
    },
  };
}

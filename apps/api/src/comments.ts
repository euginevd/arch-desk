import { type Anchor, designSections, isIn, type Place, placeOf } from "@arch-desk/checks";
import type { Side } from "./conversation.ts";
import type { Db } from "./db.ts";
import { DesignRefused, designs, TEXT_GONE } from "./designs.ts";
import { emails } from "./emails.ts";
import type { Worker } from "./roles.ts";
import { secret } from "./vault.ts";

// Comments on exact words in a design, between a reviewer and the project team. Like a
// message (conversation.ts), a comment is only for people: no agent or model is ever given it, and it
// changes neither a finding nor a decision. It's kept apart from the design, whose words never change
// for one. Where it sits in the version being looked at is worked out each time (place.ts).

/** The most the words it's on, and the words either side, can hold. */
export const QUOTE_LENGTH = 1000;
export const AROUND_LENGTH = 80;
/** The most comments on one design, and replies in one comment. */
export const MOST = { comments: 500, notes: 200 } as const;

export interface Note {
  id: string;
  by: string;
  side: Side;
  mine: boolean;
  /** The person looking hasn't read it. Never true of their own. */
  unread: boolean;
  words: string;
  at: string;
}

export interface Comment {
  id: string;
  /** The version it was made on. */
  version: number;
  heading: string;
  /** The words it's on, or null for a whole section. */
  quote: string | null;
  /** Where it goes in the version being looked at. null when that has no words any more. */
  place: Place | null;
  resolved: { by: string; at: string } | null;
  /** The comment, then its replies. */
  notes: Note[];
}

export interface NewComment extends Omit<Anchor, "heading"> {
  /** The version on the page, and the section's id in it. */
  version: number;
  section: string;
  words: string;
}

/** Someone's words in a comment, for a list of what's waiting. */
export interface Said {
  /** The comment it's in. */
  comment: string;
  id: string;
  design: { id: string; name: string };
  team: string;
  by: string;
  words: string;
  at: string;
}

interface Row {
  id: string;
  version: number;
  heading: string;
  quote: string | null;
  before_words: string;
  after_words: string;
  words_deleted: boolean;
  resolved_by: string | null;
  resolved_at: Date | null;
}
interface NoteRow {
  id: string;
  comment_id: string;
  by: string;
  side: Side;
  mine: boolean;
  read: boolean;
  words: string;
  written_at: Date;
}
interface SaidRow {
  comment_id: string;
  id: string;
  design_id: string;
  name: string;
  team: string;
  by: string;
  words: string;
  written_at: Date;
}

const iso = (value: Date | string) => new Date(value).toISOString();
const toSaid = (row: SaidRow): Said => ({
  comment: row.comment_id,
  id: row.id,
  design: { id: row.design_id, name: row.name },
  team: row.team,
  by: row.by,
  words: row.words,
  at: iso(row.written_at),
});
const SAID = `
  SELECT n.comment_id, n.id, c.design_id, d.name, t.name AS team, p.name AS by, n.words, n.written_at
    FROM comment_notes n
    JOIN design_comments c ON c.id = n.comment_id
    JOIN designs d ON d.id = c.design_id
    JOIN project_teams t ON t.id = d.team_id
    JOIN people p ON p.id = n.written_by`;

type Who = Pick<Worker, "orgId" | "id" | "teams">;

export function comments(db: Db) {
  /** Someone on the design's own team writes for the team, whatever else they are. */
  async function sideOf(tx: Db, { orgId, teams }: Who, designId: string): Promise<Side> {
    const team = await designs(tx).teamOf(orgId, designId);
    if (team === null) throw new DesignRefused("missing", "No such design.");
    return teams.some((own) => own.id === team) ? "team" : "architect";
  }
  const audit = (tx: Db, { orgId, id }: Who, action: string, detail: object) =>
    tx.query(
      "INSERT INTO audit_log (actor_id, org_id, action, detail) VALUES ($1, $2, $3, $4::jsonb)",
      [id, orgId, action, JSON.stringify(detail)],
    );
  const note = async (tx: Db, commentId: string, side: Side, words: string, byId: string) => {
    const { rows } = await tx.query<{ id: string }>(
      `INSERT INTO comment_notes (comment_id, side, words, written_by)
       VALUES ($1, $2, $3, $4) RETURNING id`,
      [commentId, side, secret(words), byId],
    );
    return rows[0]?.id ?? "";
  };
  /** A comment on this design, held so two people can't change it at once. */
  async function held(tx: Db, orgId: string, designId: string, id: string) {
    const { rows } = await tx.query<{ resolved: boolean; notes: number }>(
      `SELECT resolved_at IS NOT NULL AS resolved,
              (SELECT count(*)::int FROM comment_notes WHERE comment_id = c.id) AS notes
         FROM design_comments c
        WHERE org_id = $1 AND design_id = $2 AND id = $3 FOR UPDATE`,
      [orgId, designId, id],
    );
    if (!rows[0]) throw new DesignRefused("missing", "No such comment.");
    return rows[0];
  }

  return {
    /**
     * The comments made up to this version, or up to the latest, oldest first. null when there's no
     * such version. The caller has checked they may open the design.
     */
    async list({ orgId, id }: Who, designId: string, version?: number): Promise<Comment[] | null> {
      const at = await designs(db).version(orgId, designId, version);
      if (!at) return null;
      const [{ rows }, notes] = await Promise.all([
        db.query<Row>(
          `SELECT c.id, c.version, c.heading, c.quote, c.before_words, c.after_words,
                  c.words_deleted, p.name AS resolved_by, c.resolved_at
             FROM design_comments c LEFT JOIN people p ON p.id = c.resolved_by
            WHERE c.org_id = $1 AND c.design_id = $2 AND c.version <= $3
            ORDER BY (SELECT min(n) FROM comment_notes WHERE comment_id = c.id)`,
          [orgId, designId, at.version],
        ),
        db.query<NoteRow>(
          `SELECT n.id, n.comment_id, p.name AS by, n.side, n.written_by = $2 AS mine, n.words,
                  n.written_at, EXISTS (SELECT 1 FROM comment_reads s
                                         WHERE s.person_id = $2 AND s.note_id = n.id) AS read
             FROM comment_notes n
             JOIN design_comments c ON c.id = n.comment_id
             JOIN people p ON p.id = n.written_by
            WHERE c.org_id = $1 AND c.design_id = $3 AND c.version <= $4 ORDER BY n.n`,
          [orgId, id, designId, at.version],
        ),
      ]);
      const sections = rows.length ? designSections(at.text, at.parts, at.source.files) : [];
      return rows.map((row) => ({
        id: row.id,
        version: row.version,
        heading: row.heading,
        quote: row.quote,
        place:
          at.textDeletedAt || row.words_deleted
            ? null
            : placeOf(sections, {
                heading: row.heading,
                quote: row.quote,
                before: row.before_words,
                after: row.after_words,
              }),
        resolved:
          row.resolved_at && row.resolved_by
            ? { by: row.resolved_by, at: iso(row.resolved_at) }
            : null,
        notes: notes.rows
          .filter((each) => each.comment_id === row.id)
          .map((each) => ({
            id: each.id,
            by: each.by,
            side: each.side,
            mine: each.mine,
            unread: !each.mine && !each.read,
            words: each.words,
            at: iso(each.written_at),
          })),
      }));
    },

    /** Starts one on the latest version. Its words have to be in the section it names. */
    start: (who: Who, designId: string, input: NewComment): Promise<string> =>
      db.transaction(async (tx) => {
        const side = await sideOf(tx, who, designId);
        const at = await designs(tx).version(who.orgId, designId);
        if (!at) throw new DesignRefused("missing", "No such design.");
        if (at.version !== input.version) {
          throw new DesignRefused(
            "changed",
            `Version ${String(at.version)} has come in. Open it, and comment there.`,
          );
        }
        if (at.textDeletedAt) throw new DesignRefused("not-ready", TEXT_GONE);
        const section = designSections(at.text, at.parts, at.source.files).find(
          (each) => each.id === input.section,
        );
        const anchor = { ...input, heading: section?.heading ?? "" };
        if (!section || !isIn(section, anchor)) {
          throw new DesignRefused("wrong", "Those words aren't in that part of the design.");
        }
        const { rows: counted } = await tx.query<{ n: number }>(
          "SELECT count(*)::int AS n FROM design_comments WHERE design_id = $1",
          [designId],
        );
        if ((counted[0]?.n ?? 0) >= MOST.comments) {
          throw new DesignRefused("too-many", "This design has all the comments it can hold.");
        }
        const { rows } = await tx.query<{ id: string }>(
          `INSERT INTO design_comments
             (org_id, design_id, version, heading, quote, before_words, after_words)
           VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
          [
            ...[who.orgId, designId, at.version, secret(anchor.heading), secret(anchor.quote)],
            ...[secret(anchor.before), secret(anchor.after)],
          ],
        );
        const id = rows[0]?.id ?? "";
        await note(tx, id, side, input.words, who.id);
        await audit(tx, who, "design.comment", {
          design: designId,
          version: at.version,
          comment: id,
        });
        await emails(tx).message(who.orgId, designId, side, who.id);
        return id;
      }),

    reply: (who: Who, designId: string, id: string, words: string): Promise<string> =>
      db.transaction(async (tx) => {
        const side = await sideOf(tx, who, designId);
        const now = await held(tx, who.orgId, designId, id);
        if (now.resolved) {
          throw new DesignRefused("decided", "It's been resolved. Open it again to reply.");
        }
        if (now.notes >= MOST.notes) {
          throw new DesignRefused("too-many", "This comment has all the replies it can hold.");
        }
        const reply = await note(tx, id, side, words, who.id);
        await audit(tx, who, "design.comment-reply", { design: designId, comment: id });
        await emails(tx).message(who.orgId, designId, side, who.id);
        return reply;
      }),

    /** Resolves it, or opens it again. Either side can, and it's logged. */
    resolve: (who: Who, designId: string, id: string, resolved: boolean): Promise<void> =>
      db.transaction(async (tx) => {
        const now = await held(tx, who.orgId, designId, id);
        if (now.resolved === resolved) return;
        await tx.query(
          `UPDATE design_comments
              SET resolved_by = $2, resolved_at = CASE WHEN $2::text IS NULL THEN NULL ELSE now() END
            WHERE id = $1`,
          [id, resolved ? who.id : null],
        );
        await audit(tx, who, resolved ? "design.comment-resolved" : "design.comment-reopened", {
          design: designId,
          comment: id,
        });
      }),

    /** This person has read everything in the design's comments up to this one. */
    async read({ orgId, id }: Who, designId: string, upTo: string): Promise<void> {
      await db.query(
        `INSERT INTO comment_reads (person_id, note_id)
         SELECT $2, n.id FROM comment_notes n JOIN design_comments c ON c.id = n.comment_id
          WHERE c.org_id = $1 AND c.design_id = $3 AND n.written_by <> $2
            AND n.n <= (SELECT u.n FROM comment_notes u JOIN design_comments own ON own.id = u.comment_id
                         WHERE u.id = $4 AND own.design_id = $3)
         ON CONFLICT DO NOTHING`,
        [orgId, id, designId, upTo],
      );
    },

    /** What reviewers wrote on this person's teams' designs that they haven't read, newest first. */
    async unread({ orgId, id, teams }: Who, most: number): Promise<Said[]> {
      const { rows } = await db.query<SaidRow>(
        `${SAID}
          WHERE c.org_id = $1 AND d.team_id = ANY($2::text[]) AND n.side = 'architect'
            AND n.written_by <> $3 AND c.resolved_at IS NULL
            AND NOT EXISTS (SELECT 1 FROM comment_reads s
                             WHERE s.person_id = $3 AND s.note_id = n.id)
          ORDER BY n.n DESC LIMIT $4`,
        [orgId, teams.map((team) => team.id), id, most],
      );
      return rows.map(toSaid);
    },

    /** Open comments whose last words are a team's, and this reviewer hasn't read, oldest first. */
    async waiting({ orgId, id, teams }: Who): Promise<Said[]> {
      const { rows } = await db.query<SaidRow>(
        `${SAID}
          WHERE c.org_id = $1 AND n.side = 'team' AND c.resolved_at IS NULL
            AND NOT d.team_id = ANY($2::text[])
            AND NOT EXISTS (SELECT 1 FROM comment_notes l
                             WHERE l.comment_id = n.comment_id AND l.n > n.n)
            AND NOT EXISTS (SELECT 1 FROM comment_reads s
                             WHERE s.person_id = $3 AND s.note_id = n.id)
          ORDER BY n.n`,
        [orgId, teams.map((team) => team.id), id],
      );
      return rows.map(toSaid);
    },
  };
}

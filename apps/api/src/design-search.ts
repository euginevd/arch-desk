import {
  designSections,
  type KeyFacts,
  keyFacts,
  searchDesign,
  type SectionHit,
  searchTerms,
} from "@arch-desk/checks";
import type { Db } from "./db.ts";
import type { Design } from "@arch-desk/schemas";
import type { Worker } from "./roles.ts";
import { teamsSeen } from "./work.ts";

// Searches inside designs. They're sealed in the database, so it can't look inside them itself, and
// there's no index, because that would be a second copy anyone with the database could read. The
// latest version of each design this person may open is opened here a few at a time, looked through
// and let go. Whose designs those are is part of the query, so nothing else is ever opened.

/** How many are open at once. */
const AT_ONCE = 40;
/** The most a search answers with. */
export const MOST_FOUND = 20;

export interface FoundDesign {
  id: string;
  name: string;
  team: string;
  /** The version that was searched, which is the latest. */
  version: number;
  hits: SectionHit[];
}
export interface SearchAnswer {
  found: FoundDesign[];
  /** How many more matched than are here. */
  leftOut: number;
  /** How many designs were looked through. */
  searched: number;
  /** How many couldn't be, because their text has been deleted. */
  textGone: number;
}
export interface DesignFacts extends KeyFacts {
  id: string;
  name: string;
  team: string;
  version: number;
}

interface Row {
  id: string;
  name: string;
  team: string;
  version: number;
}
interface Opened extends Row {
  body: string;
  parts: Partial<Design["parts"]>;
  source: Design["source"];
}

export function designSearch(db: Db) {
  /** Opens each design this person may, a few at a time. Says how many have no text any more. */
  async function eachOpen(worker: Worker, look: (design: Opened) => void) {
    const { rows } = await db.query<Row & { gone: boolean }>(
      `SELECT DISTINCT ON (d.id) d.id, d.name, t.name AS team, v.version,
              v.text_deleted_at IS NOT NULL AS gone
         FROM designs d
         JOIN project_teams t ON t.id = d.team_id
         JOIN design_versions v ON v.design_id = d.id
        WHERE d.org_id = $1 AND ($2::text[] IS NULL OR d.team_id = ANY($2::text[]))
        ORDER BY d.id DESC, v.version DESC`,
      [worker.orgId, teamsSeen(worker) ?? null],
    );
    const open = rows.filter((row) => !row.gone);
    for (let at = 0; at < open.length; at += AT_ONCE) {
      const some = open.slice(at, at + AT_ONCE);
      const { rows: texts } = await db.query<Pick<Opened, "id" | "body" | "parts" | "source">>(
        `SELECT v.design_id AS id, v.body, v.parts, v.source
           FROM design_versions v
           JOIN unnest($2::text[], $3::int[]) AS want (id, version)
             ON v.design_id = want.id AND v.version = want.version
          WHERE v.org_id = $1`,
        [worker.orgId, some.map((row) => row.id), some.map((row) => row.version)],
      );
      const byId = new Map(texts.map((text) => [text.id, text]));
      for (const row of some) {
        const text = byId.get(row.id);
        if (text) look({ ...row, ...text });
      }
    }
    return { searched: open.length, textGone: rows.length - open.length };
  }

  return {
    /** "all" needs every word. "any" is for several ways to say one thing. */
    async find(worker: Worker, query: string, need: "all" | "any" = "all"): Promise<SearchAnswer> {
      const terms = searchTerms(query);
      const found: (FoundDesign & { score: number })[] = [];
      const counted = await eachOpen(worker, ({ id, name, team, version, body, parts, source }) => {
        const sections = designSections(body, parts, source.files);
        const match = searchDesign(terms, { name, sections }, need);
        if (match) found.push({ id, name, team, version, ...match });
      });
      // The newest first among equals, which is how they came.
      found.sort((a, b) => b.score - a.score);
      return {
        found: found
          .slice(0, MOST_FOUND)
          .map(({ id, name, team, version, hits }) => ({ id, name, team, version, hits })),
        leftOut: Math.max(0, found.length - MOST_FOUND),
        ...counted,
      };
    },

    /** The key facts each design states about itself. */
    async facts(worker: Worker): Promise<{ designs: DesignFacts[]; textGone: number }> {
      const all: DesignFacts[] = [];
      const { textGone } = await eachOpen(worker, ({ id, name, team, version, body }) => {
        all.push({ id, name, team, version, ...keyFacts(body) });
      });
      return { designs: all, textGone };
    },
  };
}

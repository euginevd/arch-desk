import { ARCHITECTS, type Architect, type ReviewedDesign, textFor } from "@arch-desk/architecture";
import { quoteIsIn } from "@arch-desk/checks";
import type { Level } from "@arch-desk/schemas";
import { z } from "zod";
import { agentLabel } from "./board.ts";
import type { Db } from "./db.ts";
import { secret } from "./vault.ts";
import { DesignRefused, designs, TEXT_GONE } from "./designs.ts";
import { rules } from "./rules.ts";

// What people say back about a finding: a project team says it's fixed, a named architect says
// it's right or wrong, or that something was missed. None of it changes the finding or a decision.

export interface Claim {
  findingId: string;
  /** The version it was said on. A later version's review has checked it. */
  version: number;
  note: string;
  by: string;
  at: string;
}

export interface Mark {
  findingId: string;
  right: boolean;
  note: string | null;
  by: string;
  at: string;
}

export interface NewMiss {
  /** null when no rule covers it. */
  rule: string | null;
  level: Level;
  agent: Architect;
  title: string;
  where: string;
  quote: string;
  why: string;
  fix: string | null;
}

export interface Miss extends NewMiss {
  id: string;
  design: { id: string; name: string; version: number };
  reviewId: string;
  by: string;
  at: string;
}

/** A missed problem as a draft test design, for scripts/evals-from-miss.ts. */
export interface MissExport {
  miss: string;
  warning: string;
  files: { "v1/design.md": string; "expected.json": string };
}

/** What anyone taking a real design out of arch-desk has to read first. */
export const MADE_UP_WARNING =
  "This is a real design. Rewrite it as made-up before it goes into the repo: change every company, person, system, place and number, and keep only the problem. Then take this warning out.";

const iso = (value: Date) => new Date(value).toISOString();
const isId = (value: string) => z.uuid().safeParse(value).success;

export function feedback(db: Db) {
  const store = designs(db);
  const audit = (tx: Db, byId: string, orgId: string, action: string, detail: object) =>
    tx.query(
      "INSERT INTO audit_log (actor_id, org_id, action, detail) VALUES ($1, $2, $3, $4::jsonb)",
      [byId, orgId, action, JSON.stringify(detail)],
    );

  /** A finding in a review that has reached its draft, held so it can't be decided meanwhile. */
  async function finding(tx: Db, orgId: string, reviewId: string, findingId: string) {
    const { rows } = isId(reviewId)
      ? await tx.query<{ design_id: string; status: string; latest: boolean }>(
          `SELECT r.design_id, f.status,
                  NOT EXISTS (SELECT 1 FROM design_reviews n
                               WHERE n.design_id = r.design_id
                                 AND n.design_version > r.design_version) AS latest
             FROM design_findings f JOIN design_reviews r ON r.id = f.review_id
            WHERE r.org_id = $1 AND r.id = $2 AND f.id = $3`,
          [orgId, reviewId, findingId],
        )
      : { rows: [] };
    if (!rows[0]) throw new DesignRefused("missing", "No such finding.");
    return rows[0];
  }

  const MISS = `
    SELECT m.*, r.design_id, r.design_version, d.name AS design_name, p.name AS by
      FROM missed_problems m
      JOIN design_reviews r ON r.id = m.review_id
      JOIN designs d ON d.id = r.design_id
      JOIN people p ON p.id = m.recorded_by`;
  interface MissRow extends Omit<NewMiss, "where"> {
    id: string;
    review_id: string;
    design_id: string;
    design_version: number;
    design_name: string;
    place: string;
    by: string;
    recorded_at: Date;
  }
  const toMiss = (row: MissRow): Miss => ({
    id: row.id,
    design: { id: row.design_id, name: row.design_name, version: row.design_version },
    reviewId: row.review_id,
    rule: row.rule,
    level: row.level,
    agent: row.agent,
    title: row.title,
    where: row.place,
    quote: row.quote,
    why: row.why,
    fix: row.fix,
    by: row.by,
    at: iso(row.recorded_at),
  });

  return {
    /**
     * The project team says it fixed a finding, or takes that back with no note. It stays open, and
     * still blocks signing, until the next version's review has looked.
     */
    claimFixed: (
      orgId: string,
      at: { reviewId: string; findingId: string },
      input: { note: string | null; byId: string },
    ): Promise<void> =>
      db.transaction(async (tx) => {
        const found = await finding(tx, orgId, at.reviewId, at.findingId);
        if (!found.latest) {
          throw new DesignRefused("decided", "A newer version is in review, so say it there.");
        }
        if (found.status === "fixed") {
          throw new DesignRefused("decided", `${at.findingId} is already fixed.`);
        }
        const key = [at.reviewId, at.findingId];
        if (input.note === null) {
          await tx.query(
            "DELETE FROM finding_claims WHERE review_id = $1 AND finding_id = $2",
            key,
          );
        } else {
          await tx.query(
            `INSERT INTO finding_claims (review_id, finding_id, note, claimed_by)
             VALUES ($1, $2, $3, $4)
             ON CONFLICT (review_id, finding_id) DO UPDATE
               SET note = EXCLUDED.note, claimed_by = EXCLUDED.claimed_by, claimed_at = now()`,
            [...key, secret(input.note), input.byId],
          );
        }
        await audit(
          tx,
          input.byId,
          orgId,
          input.note === null ? "finding.unclaim-fixed" : "finding.claim-fixed",
          { design: found.design_id, review: at.reviewId, finding: at.findingId },
        );
      }),

    /** The latest claim on each finding, up to this version of the design. */
    async claims(designId: string, version: number): Promise<Claim[]> {
      const { rows } = await db.query<{
        finding_id: string;
        design_version: number;
        note: string;
        by: string;
        claimed_at: Date;
      }>(
        `SELECT DISTINCT ON (c.finding_id) c.finding_id, r.design_version, c.note, c.claimed_at,
                p.name AS by
           FROM finding_claims c
           JOIN design_reviews r ON r.id = c.review_id
           JOIN people p ON p.id = c.claimed_by
          WHERE r.design_id = $1 AND r.design_version <= $2
          ORDER BY c.finding_id, r.design_version DESC`,
        [designId, version],
      );
      return rows.map((row) => ({
        findingId: row.finding_id,
        version: row.design_version,
        note: row.note,
        by: row.by,
        at: iso(row.claimed_at),
      }));
    },

    /** A named architect says a finding is right or wrong. Saying it again replaces it. */
    mark: (
      orgId: string,
      at: { reviewId: string; findingId: string },
      input: { right: boolean; note: string | null; byId: string },
    ): Promise<void> =>
      db.transaction(async (tx) => {
        const found = await finding(tx, orgId, at.reviewId, at.findingId);
        await tx.query(
          `INSERT INTO finding_marks (review_id, finding_id, is_right, note, marked_by)
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (review_id, finding_id) DO UPDATE
             SET is_right = EXCLUDED.is_right, note = EXCLUDED.note,
                 marked_by = EXCLUDED.marked_by, marked_at = now()`,
          [at.reviewId, at.findingId, input.right, secret(input.note), input.byId],
        );
        await audit(tx, input.byId, orgId, "finding.mark", {
          design: found.design_id,
          review: at.reviewId,
          finding: at.findingId,
          right: input.right,
        });
      }),

    async marks(reviewId: string): Promise<Mark[]> {
      const { rows } = await db.query<{
        finding_id: string;
        is_right: boolean;
        note: string | null;
        by: string;
        marked_at: Date;
      }>(
        `SELECT m.finding_id, m.is_right, m.note, m.marked_at, p.name AS by
           FROM finding_marks m JOIN people p ON p.id = m.marked_by WHERE m.review_id = $1`,
        [reviewId],
      );
      return rows.map((row) => ({
        findingId: row.finding_id,
        right: row.is_right,
        note: row.note,
        by: row.by,
        at: iso(row.marked_at),
      }));
    },

    /** Records a problem no architect raised. Its quote has to be in what that architect read. */
    async recordMiss(orgId: string, reviewId: string, miss: NewMiss, byId: string): Promise<Miss> {
      const review = await store.review(orgId, reviewId);
      const at = review && (await store.version(orgId, review.designId, review.version));
      if (!review || !at) throw new DesignRefused("missing", "No such review.");
      if (!["drafted", "sent-back", "signed", "rejected"].includes(review.status)) {
        throw new DesignRefused("not-ready", "Wait for the draft, in case a reviewer finds it.");
      }
      if (miss.rule) {
        const used = await rules(db).version(orgId, review.rules.version ?? 0);
        if (!used?.rules.some((rule) => rule.id === miss.rule)) {
          throw new DesignRefused("wrong", `${miss.rule} isn't in the rules this review used.`);
        }
      }
      if (at.textDeletedAt) throw new DesignRefused("not-ready", TEXT_GONE);
      if (!quoteIsIn(at.text, miss.quote)) {
        throw new DesignRefused(
          "wrong",
          "Those words aren't in the design. Copy one passage of 12 letters or more exactly.",
        );
      }
      // Its draft came out, so intake found all four parts.
      const design = { ...at, id: review.designId, name: at.design.name } as ReviewedDesign;
      if (!quoteIsIn(textFor(miss.agent, design), miss.quote)) {
        const could = ARCHITECTS.filter((name) => quoteIsIn(textFor(name, design), miss.quote));
        throw new DesignRefused(
          "wrong",
          `The ${agentLabel(miss.agent).toLowerCase()} isn't given that part of the design. ${could
            .map(agentLabel)
            .join(" or ")} reads it.`,
        );
      }
      return db.transaction(async (tx) => {
        const { rows } = await tx.query<{ id: string }>(
          `INSERT INTO missed_problems
             (org_id, review_id, rule, level, agent, title, place, quote, why, fix, recorded_by)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
          [
            orgId,
            reviewId,
            miss.rule,
            miss.level,
            miss.agent,
            secret(miss.title),
            secret(miss.where),
            secret(miss.quote),
            secret(miss.why),
            secret(miss.fix),
            byId,
          ],
        );
        const id = rows[0]?.id;
        const saved = await tx.query<MissRow>(`${MISS} WHERE m.id = $1`, [id]);
        if (!id || !saved.rows[0]) throw new Error("The missed problem wasn't saved");
        await audit(tx, byId, orgId, "miss.record", {
          design: review.designId,
          review: reviewId,
          miss: id,
        });
        return toMiss(saved.rows[0]);
      });
    },

    /** Everything that was missed, newest first, or only in one review. */
    async misses(orgId: string, reviewId?: string): Promise<Miss[]> {
      const { rows } = await db.query<MissRow>(
        `${MISS} WHERE m.org_id = $1 AND ($2::uuid IS NULL OR m.review_id = $2)
          ORDER BY m.recorded_at DESC, m.id DESC`,
        [orgId, reviewId ?? null],
      );
      return rows.map(toMiss);
    },

    /**
     * A missed problem in the format of evals/designs, for a person to rewrite as made-up. The
     * script that takes it in checks it again, and asks for the parts this can't know.
     */
    async exportMiss(orgId: string, id: string): Promise<MissExport | null> {
      const { rows } = await db.query<MissRow>(`${MISS} WHERE m.org_id = $1 AND m.id = $2`, [
        orgId,
        id,
      ]);
      if (!rows[0]) return null;
      const miss = toMiss(rows[0]);
      const at = await store.version(orgId, miss.design.id, miss.design.version);
      if (!at) return null;
      if (at.textDeletedAt) throw new DesignRefused("not-ready", TEXT_GONE);
      const expected = {
        title: miss.title,
        about: `Written from a problem the ${agentLabel(miss.agent).toLowerCase()} missed.`,
        ai: at.design.aiSystem,
        heldBack: false,
        clean: false,
        versions: {
          v1: {
            problems: [
              {
                // The script gives it its id, its kind and a rule from evals/rules.
                id: "",
                plant: "",
                title: miss.title,
                rule: miss.rule ?? "",
                agents: [miss.agent],
                level: miss.level,
                where: miss.where,
                evidence: { kind: "quoted", quote: miss.quote },
                clues: [],
                why: miss.why,
                fix: miss.fix ?? "",
              },
            ],
            fineAsIs: [],
          },
        },
      };
      return {
        miss: miss.id,
        warning: MADE_UP_WARNING,
        files: {
          "v1/design.md": `<!-- WARNING: ${MADE_UP_WARNING} -->\n\n${at.text}\n`,
          "expected.json": `${JSON.stringify(expected, null, 2)}\n`,
        },
      };
    },
  };
}

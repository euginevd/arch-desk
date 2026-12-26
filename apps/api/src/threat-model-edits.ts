import { type ThreatModel, threatLevel } from "@arch-desk/architecture";
import { quoteIsIn } from "@arch-desk/checks";
import { LEVELS, LevelSchema, Line, Paragraph } from "@arch-desk/schemas";
import { z } from "zod";
import { brandOf } from "./brand.ts";
import type { Db } from "./db.ts";
import { DesignRefused, designs, type ExceptionView, sha256, TEXT_GONE } from "./designs.ts";
import type { Worker } from "./roles.ts";
import { buildThreatModelPage } from "./threat-model-page.ts";
import { type KeptThreatModel, threatModels } from "./threat-models.ts";
import { secret } from "./vault.ts";

// What a security reviewer does with a threat model (docs/ai-reviewers.md 5): correct a threat, add
// one the agent missed, then sign it. Each change is a new threat model, so the one before stays as it
// was. And every open security risk across the designs, in one list.

const SaidSchema = z.strictObject({
  how: Paragraph,
  likelihood: LevelSchema,
  impact: LevelSchema,
  /** What would close it, or null when the design has enough. */
  missing: Paragraph.nullable(),
  test: Paragraph,
});
export const EditThreatSchema = SaidSchema;
export const AddThreatSchema = SaidSchema.extend({
  title: Line,
  /** The ids of the parts it's about. */
  at: z.array(z.string()).min(1).max(8),
  /** The design's own words that show it. */
  quote: Paragraph,
});

/** Highest level first, as the agent's own are. */
const sorted = (threats: ThreatModel["threats"]) =>
  [...threats].sort(
    (a, b) => LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level) || a.id.localeCompare(b.id),
  );

export function threatModelEdits(db: Db) {
  /** The one that counts, held with its review so nobody signs the decision in between. */
  async function held(tx: Db, worker: Worker, designId: string, id: string) {
    const store = designs(tx);
    const at = await store.version(worker.orgId, designId);
    const found = at && (await threatModels(tx).current(worker.orgId, designId, at.version));
    if (!found || found.id !== id) {
      throw new DesignRefused("changed", "There's a newer threat model. Read that one first.");
    }
    const { rows } = await tx.query<{ review_id: string; status: string }>(
      `SELECT r.id AS review_id, r.status FROM threat_models t
         JOIN design_reviews r ON r.id = t.review_id WHERE t.id = $1 FOR NO KEY UPDATE OF r`,
      [id],
    );
    const [review] = rows;
    if (review?.status !== "drafted") {
      throw new DesignRefused("decided", "The design is decided, so its threat model is fixed.");
    }
    if (found.signed) {
      throw new DesignRefused("decided", `${found.signed.by} has signed it, so it's fixed.`);
    }
    return { at, found, reviewId: review.review_id };
  }

  async function change(
    worker: Worker,
    designId: string,
    id: string,
    what: string,
    edit: (model: ThreatModel, text: string) => ThreatModel,
  ): Promise<void> {
    await db.transaction(async (tx) => {
      const { at, found, reviewId } = await held(tx, worker, designId, id);
      if (at.textDeletedAt) throw new DesignRefused("not-ready", TEXT_GONE);
      const now = edit(found.model, at.text);
      const model = { ...now, threats: sorted(now.threats) };
      const body = JSON.stringify(model);
      const writtenAt = new Date().toISOString();
      const { rows } = await tx.query<{ id: string }>(
        "SELECT 'TM-' || lpad(nextval('threat_model_numbers')::text, 4, '0') AS id",
      );
      const next = rows[0]?.id ?? "";
      const kept: Omit<KeptThreatModel, "decision"> = {
        ...found,
        ...{ id: next, model, sha256: sha256(body), askedBy: worker.name, writtenAt },
        ...{ edits: found.id, signed: null },
      };
      const design = { name: at.design.name, sha256: at.sha256 };
      const page = buildThreatModelPage(kept, design, null, await brandOf(tx, worker.orgId));
      await tx.query(
        `INSERT INTO threat_models (id, org_id, review_id, design_id, design_version, status, asked_by,
                                    ended_at, agent, model, body, sha256, html, edits)
         VALUES ($1, $2, $3, $4, $5, 'done', $6, $7, $8, $9, $10, $11, $12, $13)`,
        [
          ...[next, worker.orgId, reviewId, designId, at.version, worker.id, writtenAt],
          ...[found.writtenBy, found.ranOn, secret(body), sha256(body), secret(page), found.id],
        ],
      );
      await audit(tx, worker, "threat-model.edit", {
        ...{ threatModel: next, before: found.id, design: designId, what, sha256: sha256(body) },
      });
    });
  }
  const audit = (tx: Db, worker: Worker, action: string, detail: object) =>
    tx.query(
      "INSERT INTO audit_log (actor_id, org_id, action, detail) VALUES ($1, $2, $3, $4::jsonb)",
      [worker.id, worker.orgId, action, JSON.stringify(detail)],
    );

  return {
    edit: (
      worker: Worker,
      designId: string,
      id: string,
      threat: string,
      said: z.infer<typeof EditThreatSchema>,
    ) =>
      change(worker, designId, id, threat, (model) => {
        if (!model.threats.some((each) => each.id === threat)) {
          throw new DesignRefused("missing", "No such threat.");
        }
        return {
          ...model,
          threats: model.threats.map((each) =>
            each.id === threat
              ? { ...each, ...said, level: threatLevel(said.likelihood, said.impact) }
              : each,
          ),
        };
      }),

    add: (
      worker: Worker,
      designId: string,
      id: string,
      { at, ...said }: z.infer<typeof AddThreatSchema>,
    ) =>
      change(worker, designId, id, "new", (model, text) => {
        const parts = [
          ...model.assets.map(({ id: part, name }) => [part, name] as const),
          ...model.boundaries.map(({ id: part, name }) => [part, name] as const),
          ...model.flows.map(({ id: part, from, to }) => [part, `${from} to ${to}`] as const),
        ];
        const names = at.map((part) => parts.find(([each]) => each === part)?.[1]);
        if (names.some((name) => !name)) throw new DesignRefused("missing", "No such part.");
        // Held to what the agent is: a threat is about this design, in its own words.
        if (!quoteIsIn(text, said.quote)) {
          throw new DesignRefused("wrong", "Copy the design's own words exactly for the quote.");
        }
        const last = Math.max(0, ...model.threats.map((each) => Number(each.id.slice(2))));
        if (last >= 99) throw new DesignRefused("wrong", "That's as many threats as it can have.");
        return {
          ...model,
          threats: [
            ...model.threats,
            {
              ...{ ...said, at, id: `T-${String(last + 1).padStart(2, "0")}` },
              ...{ where: names.join(", "), level: threatLevel(said.likelihood, said.impact) },
              ...{ stops: [], rule: null, findings: [], owasp: null, maestro: null },
            },
          ],
        };
      }),

    /** Says they've checked it. The design's decision is still its own. */
    async sign(worker: Worker, designId: string, id: string): Promise<void> {
      await db.transaction(async (tx) => {
        const { found } = await held(tx, worker, designId, id);
        const { rows } = await tx.query<{ mine: boolean }>(
          `SELECT EXISTS (SELECT 1 FROM design_versions
                           WHERE design_id = $1 AND submitted_by = $2) AS mine`,
          [designId, worker.id],
        );
        if (rows[0]?.mine) {
          throw new DesignRefused(
            "not-yours",
            "You sent this design in, so someone else signs it.",
          );
        }
        await tx.query("UPDATE threat_models SET signed_by = $2, signed_at = now() WHERE id = $1", [
          id,
          worker.id,
        ]);
        await audit(tx, worker, "threat-model.sign", {
          ...{ threatModel: id, design: designId, sha256: found.sha256 },
        });
      });
    },
  };
}

export interface SecurityRisks {
  threats: {
    /** The threat model it's in, and its own id there. */
    threatModel: string;
    id: string;
    title: string;
    level: ThreatModel["threats"][number]["level"];
    missing: string;
    design: { id: string; name: string; team: string };
    signed: boolean;
  }[];
  /** Exceptions the security reviewer's findings led to. */
  exceptions: ExceptionView[];
}

/** Every open threat on the newest version of each design, and every exception to a security rule. */
export async function securityRisks(db: Db, orgId: string): Promise<SecurityRisks> {
  const [{ rows }, all] = await Promise.all([
    db.query<{ design_id: string; name: string; team: string; version: number }>(
      `SELECT DISTINCT ON (t.design_id) t.design_id, d.name, p.name AS team, t.design_version AS version
         FROM threat_models t JOIN designs d ON d.id = t.design_id
         JOIN project_teams p ON p.id = d.team_id
         JOIN design_reviews r ON r.id = t.review_id
        WHERE t.org_id = $1 AND t.status = 'done' AND r.status <> 'rejected'
        ORDER BY t.design_id, t.design_version DESC`,
      [orgId],
    ),
    designs(db).exceptions(orgId),
  ]);
  const models = await Promise.all(
    rows.map(async (row) => ({
      row,
      kept: await threatModels(db).current(orgId, row.design_id, row.version),
    })),
  );
  return {
    threats: models
      .flatMap(({ row, kept }) =>
        (kept?.model.threats ?? []).flatMap(({ id, title, level, missing }) =>
          missing && kept
            ? [
                {
                  ...{ threatModel: kept.id, id, title, level, missing },
                  design: { id: row.design_id, name: row.name, team: row.team },
                  signed: kept.signed !== null,
                },
              ]
            : [],
        ),
      )
      .sort((a, b) => LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level)),
    exceptions: all.filter((each) => each.security && each.state !== "closed"),
  };
}

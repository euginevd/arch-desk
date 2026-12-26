import {
  type DesignThreat,
  type ThreatModel,
  ThreatModelSchema,
  threatsIn,
} from "@arch-desk/architecture";
import type { Db } from "./db.ts";

// Threat models as they're kept (046_threat_models.sql): reading them, and locking one with its
// decision. Asking for one and writing it are in threat-model-jobs.ts.

/** The job that writes one threat model. Its ref is the threat model's id. */
export const THREAT_MODEL = "threat-model";

/** A finished threat model. */
export interface KeptThreatModel {
  id: string;
  designId: string;
  version: number;
  model: ThreatModel;
  sha256: string;
  /** The agent with its version, such as security-architect@1.2.0. */
  writtenBy: string;
  /** The AI model that answered. */
  ranOn: string;
  askedBy: string;
  writtenAt: string;
  /** The decision that locked it, or null. */
  decision: string | null;
  /** The one a security reviewer changed to make this one. Then `askedBy` is who changed it. */
  edits: string | null;
  /** The security reviewer who checked it. */
  signed: { by: string; at: string } | null;
}

/** One that was asked for, whether or not it's finished. */
export interface AskedThreatModel {
  id: string;
  status: "waiting" | "running" | "done" | "failed";
  askedBy: string;
  askedAt: string;
  problem: string | null;
}

interface Row {
  id: string;
  design_id: string;
  design_version: number;
  status: "waiting" | "done" | "failed";
  by: string;
  asked_at: Date;
  ended_at: Date | null;
  agent: string | null;
  model: string | null;
  body: string | null;
  sha256: string | null;
  problem: string | null;
  decision_id: string | null;
  edits: string | null;
  signed_by: string | null;
  signed_at: Date | null;
  running: boolean;
}

const iso = (value: Date) => new Date(value).toISOString();
const SELECT = `
  SELECT t.id, t.design_id, t.design_version, t.status, t.asked_at, t.ended_at, t.agent, t.model,
         t.body, t.sha256, t.problem, t.decision_id, t.edits, t.signed_at, s.name AS signed_by, p.name AS by,
         EXISTS (SELECT 1 FROM jobs j WHERE j.kind = '${THREAT_MODEL}' AND j.ref = t.id
                    AND j.status = 'running') AS running
    FROM threat_models t JOIN people p ON p.id = t.asked_by
    LEFT JOIN people s ON s.id = t.signed_by`;

function toKept(row: Row): KeptThreatModel | null {
  const { body, sha256, agent, model, ended_at } = row;
  if (!body || !sha256 || !agent || !model || !ended_at) return null;
  return {
    id: row.id,
    designId: row.design_id,
    version: row.design_version,
    model: ThreatModelSchema.parse(JSON.parse(body)),
    sha256,
    writtenBy: agent,
    ranOn: model,
    askedBy: row.by,
    writtenAt: iso(ended_at),
    decision: row.decision_id,
    edits: row.edits,
    signed: row.signed_by && row.signed_at ? { by: row.signed_by, at: iso(row.signed_at) } : null,
  };
}

export function threatModels(db: Db) {
  /** The one that counts: the decision's own, else the newest that was finished. */
  async function current(
    orgId: string,
    designId: string,
    version: number,
  ): Promise<KeptThreatModel | null> {
    const { rows } = await db.query<Row>(
      `${SELECT} WHERE t.org_id = $1 AND t.design_id = $2 AND t.design_version = $3
          AND t.status = 'done'
        ORDER BY t.decision_id NULLS LAST, t.ended_at DESC, t.id DESC LIMIT 1`,
      [orgId, designId, version],
    );
    return rows[0] ? toKept(rows[0]) : null;
  }

  return {
    current,

    /** The newest one anybody asked for, finished or not. */
    async latest(
      orgId: string,
      designId: string,
      version: number,
    ): Promise<AskedThreatModel | null> {
      const { rows } = await db.query<Row>(
        `${SELECT} WHERE t.org_id = $1 AND t.design_id = $2 AND t.design_version = $3
          ORDER BY t.asked_at DESC, t.id DESC LIMIT 1`,
        [orgId, designId, version],
      );
      const row = rows[0];
      return row
        ? {
            id: row.id,
            status: row.status === "waiting" && row.running ? "running" : row.status,
            askedBy: row.by,
            askedAt: iso(row.asked_at),
            problem: row.problem,
          }
        : null;
    },

    /** The page to download, exactly as it was made. */
    async page(orgId: string, id: string): Promise<string | null> {
      const { rows } = await db.query<{ html: string | null }>(
        "SELECT html FROM threat_models WHERE org_id = $1 AND id = $2",
        [orgId, id],
      );
      return rows[0]?.html ?? null;
    },

    /**
     * Locks the current one with the decision that was just made, and says which. One still being
     * written to take its place is stopped. With none finished, the one being written goes on, and
     * becomes a record of its own. Runs in the decision's transaction.
     */
    async lock(
      orgId: string,
      at: { designId: string; version: number; reviewId: string; decisionId: string },
      byId: string,
    ): Promise<KeptThreatModel | null> {
      // The engine takes the same row before it saves one, so the two can't cross.
      await db.query("SELECT 1 FROM design_reviews WHERE id = $1 FOR NO KEY UPDATE", [at.reviewId]);
      const kept = await current(orgId, at.designId, at.version);
      if (!kept) return null;
      // Its job finds out when it looks, and saves nothing.
      await db.query(
        `UPDATE threat_models SET status = 'failed', ended_at = now(), problem = $2
          WHERE review_id = $1 AND status = 'waiting'`,
        [at.reviewId, "The decision was made before this one was finished."],
      );
      await db.query("UPDATE threat_models SET decision_id = $2 WHERE id = $1", [
        kept.id,
        at.decisionId,
      ]);
      await workedOn(db, at.decisionId, kept.writtenBy);
      await db.query(
        `INSERT INTO audit_log (actor_id, org_id, action, detail)
         VALUES ($1, $2, 'threat-model.lock', $3::jsonb)`,
        [
          byId,
          orgId,
          JSON.stringify({
            threatModel: kept.id,
            design: at.designId,
            decision: at.decisionId,
            sha256: kept.sha256,
          }),
        ],
      );
      return { ...kept, decision: at.decisionId };
    },
  };
}

/** So a bad version of the agent is found through every decision its work is kept with. */
export const workedOn = (db: Db, decisionId: string, agent: string) =>
  db.query(
    "INSERT INTO decision_agents (decision_id, ref) VALUES ($1, $2) ON CONFLICT DO NOTHING",
    [decisionId, agent],
  );

/**
 * The threats of one version of a design, for go-live testing's test plan: each with its id, title,
 * place, level, how to test it, and its OWASP and MAESTRO ids. The highest level comes first. Null
 * when that version has no finished threat model. The caller checks who may open the design.
 */
export async function threatsOfDesign(
  db: Db,
  orgId: string,
  designId: string,
  version: number,
): Promise<{ threatModel: string; threats: DesignThreat[] } | null> {
  const kept = await threatModels(db).current(orgId, designId, version);
  return kept && { threatModel: kept.id, threats: threatsIn(kept.model) };
}

import {
  findingsToModel,
  MODELLER,
  modelThreats,
  type ReviewedDesign,
  type Score,
  SCORES,
  type ThreatModel,
  threatModeller,
} from "@arch-desk/architecture";
import {
  type Agent,
  type AgentRun,
  type Json,
  type LanguageModel,
  type ModelChoice,
  ModelRefused,
  runWorkflow,
} from "@arch-desk/engine";
import { agentWords } from "@arch-desk/schemas";
import { budgetOf } from "./budget.ts";
import type { Db } from "./db.ts";
import { DesignRefused, designs, sha256, TEXT_GONE } from "./designs.ts";
import { engineStatus, enqueue } from "./jobs.ts";
import type { JobHandler } from "./loop.ts";
import { modelChoice } from "./model-choice.ts";
import { modelTests } from "./model-tests.ts";
import { ASKS_NOTHING, type ProviderTerms } from "./provider-terms.ts";
import { rules } from "./rules.ts";
import { brandOf } from "./brand.ts";
import { buildThreatModelPage } from "./threat-model-page.ts";
import { THREAT_MODEL, threatModels, workedOn } from "./threat-models.ts";
import { secret } from "./vault.ts";

// Asking for a threat model of a reviewed design, and the job that writes it. The model's key is
// with the engine, so the server only queues it.

const COULD_NOT = "The security reviewer couldn't finish it. Ask again.";
const STEP = "threat-model";
const REVIEWED = ["drafted", "sent-back", "signed", "rejected"];

type Refused = { reason: DesignRefused["reason"]; message: string };

export function threatModelJobs(db: Db, terms: Pick<ProviderTerms, "stop"> = ASKS_NOTHING) {
  /** Why this version can't have a new threat model whoever asks, or null. */
  async function settled(
    from: Db,
    orgId: string,
    designId: string,
    version: number,
  ): Promise<Refused | null> {
    const { rows } = await from.query<{ status: string | null; gone: boolean }>(
      `SELECT r.status, v.text_deleted_at IS NOT NULL AS gone
         FROM design_versions v
         LEFT JOIN design_reviews r ON r.design_id = v.design_id AND r.design_version = v.version
        WHERE v.org_id = $1 AND v.design_id = $2 AND v.version = $3`,
      [orgId, designId, version],
    );
    const at = rows[0];
    if (!at) return { reason: "missing", message: "No such design." };
    if (!at.status || !REVIEWED.includes(at.status)) {
      return { reason: "not-ready", message: "The review has to finish first." };
    }
    const store = threatModels(from);
    const kept = await store.current(orgId, designId, version);
    if (kept?.decision) {
      return {
        reason: "decided",
        message: `${kept.id} was locked with ${kept.decision}, so it can't be written again.`,
      };
    }
    if (kept?.signed) {
      return {
        reason: "decided",
        message: `${kept.signed.by} has signed ${kept.id}, so it can't be written again.`,
      };
    }
    if (kept && at.status !== "drafted") {
      return {
        reason: "decided",
        message: `${kept.id} was written after the decision. It's a record of its own and never changes.`,
      };
    }
    const latest = await store.latest(orgId, designId, version);
    if (latest?.status === "waiting" || latest?.status === "running") {
      return { reason: "not-ready", message: "The security reviewer is already writing one." };
    }
    return at.gone ? { reason: "not-ready", message: TEXT_GONE } : null;
  }

  /** Why nothing can be written just now, or null. */
  async function closed(orgId: string): Promise<Refused | null> {
    if (!threatModeller()) {
      return {
        reason: "not-ready",
        message: `The ${agentWords(MODELLER)} in use here is an earlier version, and can't write one.`,
      };
    }
    const { running, hasModel } = await engineStatus(db);
    if (!running || !hasModel) {
      return {
        reason: "no-engine",
        message:
          "No engine with a model is running, so nobody can write one. Ask an admin to start one.",
      };
    }
    const stop = await terms.stop(orgId);
    if (stop) return { reason: "not-ready", message: stop };
    return (await budgetOf(db, orgId)).state === "reached"
      ? {
          reason: "not-ready",
          message: "This month's AI budget is used up, so nobody can write one until next month.",
        }
      : null;
  }

  const whyNot = async (orgId: string, designId: string, version: number) =>
    (await settled(db, orgId, designId, version)) ?? (await closed(orgId));

  return {
    whyNot,

    /** Saves the request and queues it for the engine. */
    async ask(orgId: string, designId: string, version: number, byId: string) {
      const stop = await whyNot(orgId, designId, version);
      if (stop) throw new DesignRefused(stop.reason, stop.message);
      return db.transaction(async (tx) => {
        // Held, so two people can't ask at once, and nobody signs in between.
        const { rows: held } = await tx.query<{ id: string; trace: string }>(
          `SELECT r.id, d.trace_id AS trace FROM design_reviews r JOIN designs d ON d.id = r.design_id
            WHERE r.org_id = $1 AND r.design_id = $2 AND r.design_version = $3
              FOR NO KEY UPDATE OF r`,
          [orgId, designId, version],
        );
        const again = await settled(tx, orgId, designId, version);
        if (again) throw new DesignRefused(again.reason, again.message);
        const review = held[0];
        if (!review) throw new DesignRefused("missing", "No such design.");
        const { rows } = await tx.query<{ id: string }>(
          `INSERT INTO threat_models (org_id, review_id, design_id, design_version, asked_by)
           VALUES ($1, $2, $3, $4, $5) RETURNING id`,
          [orgId, review.id, designId, version, byId],
        );
        const id = rows[0]?.id;
        if (!id) throw new Error("The request wasn't saved");
        await enqueue(tx, { orgId, kind: THREAT_MODEL, ref: id, traceId: review.trace });
        await tx.query(
          `INSERT INTO audit_log (actor_id, org_id, action, detail)
           VALUES ($1, $2, 'threat-model.ask', $3::jsonb)`,
          [byId, orgId, JSON.stringify({ threatModel: id, design: designId, version })],
        );
        return { id, status: "waiting" as const };
      });
    },
  };
}

/** Keeps a finished one that was asked for, with its page. One stopped in the meantime stays so. */
export async function keepThreatModel(
  tx: Db,
  done: {
    id: string;
    orgId: string;
    reviewId: string;
    askedBy: string;
    design: { id: string; name: string; version: number; sha256: string };
    model: ThreatModel;
    writtenBy: string;
    ranOn: string;
  },
): Promise<void> {
  const { id, orgId, reviewId, askedBy, design, model, writtenBy, ranOn } = done;
  const body = JSON.stringify(model);
  const writtenAt = new Date().toISOString();
  // Held, so it's either finished before the decision and locked with it, or after.
  await tx.query("SELECT 1 FROM design_reviews WHERE id = $1 FOR NO KEY UPDATE", [reviewId]);
  const { rows: decided } = await tx.query<{ id: string }>(
    "SELECT id FROM decision_records WHERE review_id = $1 AND status <> 'draft'",
    [reviewId],
  );
  const after = decided[0]?.id ?? null;
  const page = buildThreatModelPage(
    {
      ...{ id, designId: design.id, version: design.version, model, sha256: sha256(body) },
      ...{ writtenBy, ranOn, askedBy, writtenAt, edits: null, signed: null },
    },
    design,
    after,
    await brandOf(tx, orgId),
  );
  const { rows: written } = await tx.query(
    `UPDATE threat_models
        SET status = 'done', body = $2, sha256 = $3, html = $4, agent = $5, model = $6,
            ended_at = $7
      WHERE id = $1 AND status = 'waiting' RETURNING id`,
    [id, secret(body), sha256(body), secret(page), writtenBy, ranOn, writtenAt],
  );
  if (!written.length) return;
  if (after) await workedOn(tx, after, writtenBy);
  await tx.query(
    `INSERT INTO audit_log (actor_id, org_id, action, detail)
     VALUES (NULL, $1, 'threat-model.write', $2::jsonb)`,
    [
      orgId,
      JSON.stringify({
        ...{ threatModel: id, design: design.id, version: design.version, agent: writtenBy },
        ...{ threats: model.threats.length, sha256: sha256(body) },
      }),
    ],
  );
}

/** Writes one threat model. A try that fails is made once more, like a review's own steps. */
export function threatModelWriter(opts: {
  modelsFor: (choice: ModelChoice, scores: readonly Score[]) => (agent: Agent) => LanguageModel;
}): JobHandler {
  const fail = (tx: Db, id: string, problem: string) =>
    tx.query(
      `UPDATE threat_models SET status = 'failed', problem = $2, ended_at = now()
        WHERE id = $1 AND status = 'waiting'`,
      [id, problem],
    );
  return {
    async run(job, context) {
      const { db } = context;
      const { rows } = await db.query<{
        review_id: string;
        status: string;
        by: string;
      }>(
        `SELECT t.review_id, t.status, p.name AS by FROM threat_models t
           JOIN people p ON p.id = t.asked_by WHERE t.org_id = $1 AND t.id = $2`,
        [job.orgId, job.ref],
      );
      const asked = rows[0];
      if (asked?.status !== "waiting") return;
      /** Ends it without one. What the person reads never has the engine's own words in it. */
      const stop = (error: string, says: string) =>
        context.finish({ status: "failed", error }, async (tx) => {
          await fail(tx, job.ref, says);
        });

      const store = designs(db);
      const review = await store.review(job.orgId, asked.review_id);
      const at = review && (await store.version(job.orgId, review.designId, review.version));
      if (!at) throw new Error(`Threat model ${job.ref} has lost its design`);
      if (at.textDeletedAt) return stop(TEXT_GONE, TEXT_GONE);
      const agent = threatModeller();
      if (!agent) return stop("This version has no such job.", COULD_NOT);
      const [used, found, choice, scores] = await Promise.all([
        rules(db).version(job.orgId, review.rules.version ?? 0),
        store.findings(review.id),
        modelChoice(db, job.orgId),
        modelTests(db).scores(job.orgId),
      ]);
      const findings = findingsToModel(found);
      // The rules its review was given, and any its findings name. A review from a coding agent may
      // not say, and then it gets them all.
      const brief = review.briefs.find((each) => each.agent.startsWith(`${MODELLER}@`));
      const own = new Set([...(brief?.rules ?? []), ...findings.map((each) => each.rule)]);
      const given = (used?.rules ?? []).filter((rule) => !brief || own.has(rule.id));

      const tell = { limit: false };
      const work = async (signal: AbortSignal): Promise<Json> => {
        const run: AgentRun<ThreatModel> = await modelThreats({
          agent,
          design: { ...at, id: at.design.id, name: at.design.name } as ReviewedDesign,
          rules: given,
          findings,
          model: context.meter(opts.modelsFor(choice, [...SCORES, ...scores])(agent), agent.name),
          signal,
        });
        if (!run.ok) {
          tell.limit = run.refusal.endsWith("-limit");
          throw new Error(run.problem);
        }
        return { model: run.answer, agent: run.agent, ranOn: run.model } satisfies Json;
      };
      let outcome: Awaited<ReturnType<typeof runWorkflow>>;
      try {
        // Asked for first, so a model that can't be used is refused once, with its reason.
        opts.modelsFor(choice, [...SCORES, ...scores])(agent);
        outcome = await runWorkflow({
          store: context.store,
          signal: context.signal,
          steps: [
            {
              name: STEP,
              timeoutMs: (agent.limits.minutes + 1) * 60_000,
              run: ({ signal }) => work(signal),
            },
          ],
        });
      } catch (error) {
        if (!(error instanceof ModelRefused)) throw error;
        return stop(error.message, error.message);
      }
      context.signal.throwIfAborted();
      if (outcome.status !== "done") {
        const why = outcome.status === "gap" ? (outcome.gaps[0]?.reason ?? "") : "It was stopped.";
        return stop(
          why,
          tell.limit
            ? "The security reviewer reached its limit before it finished. Ask again, or split the design up."
            : COULD_NOT,
        );
      }
      const saved = outcome.results[STEP] as unknown as {
        model: ThreatModel;
        agent: string;
        ranOn: string;
      };
      await context.finish({ status: "done" }, (tx) =>
        keepThreatModel(tx, {
          ...{ id: job.ref, orgId: job.orgId, reviewId: review.id, askedBy: asked.by },
          design: {
            id: at.design.id,
            name: at.design.name,
            version: at.version,
            sha256: at.sha256,
          },
          ...{ model: saved.model, writtenBy: saved.agent, ranOn: saved.ranOn },
        }),
      );
    },
    async failed(tx, job) {
      await fail(tx, job.ref, COULD_NOT);
    },
  };
}

import { type Score, ScoreSchema } from "@arch-desk/architecture";
import { z } from "zod";
import type { Db } from "./db.ts";
import { cancel, enqueue, type JobStatus, latest, resume } from "./jobs.ts";

// Accuracy tests of a model, asked for by an administrator and run by the engine. The test designs
// and the scoring are in evals/, which only the engine loads. This keeps how each test is going,
// and the scores it ends with.

/** The job that tests the five AI reviewers on one model. Its ref is the test's id. */
export const MODEL_TEST = "model-test";

/**
 * What one test uses, roughly: every design twice, with some steps tried again. The tokens are what
 * the scores of 23 December 2026 took. A test in apps/worker checks the number of reviews.
 */
export const TYPICAL_TEST = { reviews: 36, input: 1_600_000, output: 900_000 } as const;

/** Whether test runs here use the owner's own Claude plan. Only a demo can turn it on. */
export async function testsOnPlan(db: Db, orgId: string): Promise<boolean> {
  const { rows } = await db.query<{ on: boolean }>(
    'SELECT tests_on_plan AS "on" FROM organisations WHERE id = $1',
    [orgId],
  );
  return rows[0]?.on ?? false;
}

export interface ModelTest {
  id: string;
  model: string;
  status: JobStatus;
  /** Reviews finished, of all it runs. Both are 0 until the engine picks it up. */
  done: number;
  total: number;
  tokens: { input: number; output: number };
  /** So far, in US dollars. Null when the model has no price here. */
  costUsd: number | null;
  askedBy: string;
  askedAt: string;
  finishedAt: string | null;
  /** Why it stopped or failed, in plain words. */
  problem: string | null;
}

/** The test can't start or stop, in words for the person. */
export class TestRefused extends Error {}

const LIVE: readonly JobStatus[] = ["queued", "running"];

interface TestRow {
  id: string;
  model: string;
  status: JobStatus;
  done: number;
  total: number;
  input: number;
  output: number;
  cost: number | null;
  asked_by: string;
  asked_at: Date;
  finished_at: Date | null;
  error: string | null;
}

const TEST = `
  SELECT t.id, t.model, t.done, t.total, t.asked_at, p.name AS asked_by,
         j.status, j.finished_at, j.error, u.input, u.output, u.cost
    FROM model_tests t
    JOIN people p ON p.id = t.asked_by
    JOIN jobs j ON j.kind = '${MODEL_TEST}' AND j.ref = t.id::text
    CROSS JOIN LATERAL (
      SELECT COALESCE(sum(input_tokens), 0)::float8 AS input,
             COALESCE(sum(output_tokens), 0)::float8 AS output,
             CASE WHEN bool_or(cost_usd IS NULL) THEN NULL
                  ELSE COALESCE(sum(cost_usd), 0)::float8 END AS cost
        FROM model_usage WHERE kind = '${MODEL_TEST}' AND ref = t.id::text) u`;

const toTest = (row: TestRow): ModelTest => ({
  id: row.id,
  model: row.model,
  status: row.status,
  done: row.done,
  total: row.total,
  tokens: { input: row.input, output: row.output },
  costUsd: row.cost,
  askedBy: row.asked_by,
  askedAt: new Date(row.asked_at).toISOString(),
  finishedAt: row.finished_at ? new Date(row.finished_at).toISOString() : null,
  problem: row.error,
});

export function modelTests(db: Db) {
  const audit = (tx: Db, byId: string, orgId: string, action: string, detail: object) =>
    tx.query(
      "INSERT INTO audit_log (actor_id, org_id, action, detail) VALUES ($1, $2, $3, $4::jsonb)",
      [byId, orgId, action, JSON.stringify(detail)],
    );

  /** Newest first. */
  async function list(from: Db, orgId: string, model?: string): Promise<ModelTest[]> {
    const { rows } = await from.query<TestRow>(
      `${TEST} WHERE t.org_id = $1 AND ($2::text IS NULL OR t.model = $2)
        ORDER BY t.asked_at DESC, t.id LIMIT 20`,
      [orgId, model ?? null],
    );
    return rows.map(toTest);
  }

  async function get(orgId: string, id: string): Promise<ModelTest | null> {
    if (!z.uuid().safeParse(id).success) return null;
    const { rows } = await db.query<TestRow>(`${TEST} WHERE t.org_id = $1 AND t.id = $2`, [
      orgId,
      id,
    ]);
    return rows[0] ? toTest(rows[0]) : null;
  }

  return {
    get,
    list: (orgId: string) => list(db, orgId),

    /**
     * Queues a test, one at a time for each organisation. One of the same model that stopped or
     * failed carries on instead, so what's already answered isn't paid for twice.
     */
    start: (orgId: string, model: string, byId: string): Promise<string> =>
      db.transaction(async (tx) => {
        // Held until the end, so two people can't start one each.
        await tx.query("SELECT 1 FROM organisations WHERE id = $1 FOR NO KEY UPDATE", [orgId]);
        if ((await list(tx, orgId)).some((each) => LIVE.includes(each.status))) {
          throw new TestRefused("A model is being checked now. Wait for it to finish, or stop it.");
        }
        const last = (await list(tx, orgId, model))[0];
        const unfinished = last?.status === "stopped" || last?.status === "failed" ? last : null;
        const job = unfinished && (await latest(tx, { kind: MODEL_TEST, ref: unfinished.id }));
        let id: string;
        if (unfinished && job && (await resume(tx, job.id))) {
          id = unfinished.id;
          await tx.query("UPDATE model_tests SET asked_by = $2, asked_at = now() WHERE id = $1", [
            id,
            byId,
          ]);
        } else {
          const { rows } = await tx.query<{ id: string }>(
            "INSERT INTO model_tests (org_id, model, asked_by) VALUES ($1, $2, $3) RETURNING id",
            [orgId, model, byId],
          );
          if (!rows[0]) throw new Error("The test wasn't saved");
          id = rows[0].id;
          await enqueue(tx, { orgId, kind: MODEL_TEST, ref: id });
        }
        await audit(tx, byId, orgId, "models.test", { test: id, model });
        return id;
      }),

    /** Stops a test. The engine lets go within seconds, and what's answered so far is kept. */
    stop: (orgId: string, id: string, byId: string): Promise<void> =>
      db.transaction(async (tx) => {
        if (!(await cancel(tx, { kind: MODEL_TEST, ref: id }))) {
          throw new TestRefused("This check isn't running.");
        }
        await audit(tx, byId, orgId, "models.test-stop", { test: id });
      }),

    async progress(id: string, done: number, total: number): Promise<void> {
      await db.query("UPDATE model_tests SET done = $2, total = $3 WHERE id = $1", [
        id,
        done,
        total,
      ]);
    },

    async save(orgId: string, id: string, scores: readonly Score[]): Promise<void> {
      for (const score of scores) {
        await db.query(
          `INSERT INTO model_scores (test_id, org_id, agent, version, model, score)
           VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
          [
            id,
            orgId,
            score.agent,
            score.version,
            score.model,
            JSON.stringify(ScoreSchema.parse(score)),
          ],
        );
      }
    },

    /** Every score from this organisation's own tests, oldest first. */
    async scores(orgId: string): Promise<Score[]> {
      const { rows } = await db.query<{ score: unknown }>(
        "SELECT score FROM model_scores WHERE org_id = $1 ORDER BY id",
        [orgId],
      );
      return z.array(ScoreSchema).parse(rows.map((row) => row.score));
    },
  };
}

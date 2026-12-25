import { costOf, type ModelCall } from "@arch-desk/engine";
import type { Db } from "./db.ts";
import { subscriptionFor } from "./features.ts";

// What an organisation's agents have spent this month, and the most its administrator lets them.
// A month is a calendar month in UTC.

/** The share of the budget where the warning starts. */
export const WARN_AT = 0.8;

const MONTH_START = "date_trunc('month', now(), 'UTC')";
const spentBy = (org: string) =>
  `(SELECT COALESCE(sum(u.cost_usd), 0) FROM model_usage u
     WHERE u.org_id = ${org} AND u.at >= ${MONTH_START})`;

/**
 * True, in SQL, for a queued job that waits for the budget: it's new, and this month's money is
 * gone. Work on the owner's own plan never waits for it. A review that has started carries on to its end, so the last few can go past the amount.
 * `job` is the name the query gives the jobs table.
 */
export const heldByBudget = (job: string) => `(
  NOT EXISTS (SELECT 1 FROM jobs e
               WHERE e.kind = ${job}.kind AND e.ref = ${job}.ref AND e.attempts > 0)
  AND NOT ${subscriptionFor(`${job}.org_id`)}
  AND EXISTS (SELECT 1 FROM model_budgets b
               WHERE b.org_id = ${job}.org_id AND b.monthly_usd <= ${spentBy("b.org_id")}))`;

/** What a person hears when their review waits. It names no amounts: those are an admin's. */
export const BUDGET_WAIT =
  "This month's AI budget is used up, so new reviews wait. This one starts by itself next month, or sooner if an admin raises the budget.";

/** Why this work hasn't started, when it's the budget. */
export async function waitingFor(
  db: Db,
  work: { kind: string; ref: string },
): Promise<string | null> {
  const { rows } = await db.query(
    `SELECT 1 FROM jobs j
      WHERE j.kind = $1 AND j.ref = $2 AND j.status = 'queued' AND ${heldByBudget("j")}`,
    [work.kind, work.ref],
  );
  return rows.length ? BUDGET_WAIT : null;
}

/** Saves what one call to a model used, with its cost at today's price. */
export async function saveUsage(
  db: Db,
  use: ModelCall & { orgId: string; kind: string; ref: string; agent: string | null },
): Promise<void> {
  await db.query(
    `INSERT INTO model_usage
       (org_id, kind, ref, agent, model, input_tokens, output_tokens, cost_usd)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [
      use.orgId,
      use.kind,
      use.ref,
      use.agent,
      use.model,
      use.input,
      use.output,
      costOf(use.model, use),
    ],
  );
}

/** Input plus output tokens that one piece of work has used since then. */
export async function usedSince(
  db: Db,
  work: { kind: string; ref: string },
  since: string | null,
): Promise<number> {
  const { rows } = await db.query<{ tokens: number }>(
    `SELECT COALESCE(sum(input_tokens + output_tokens), 0)::float8 AS tokens FROM model_usage
      WHERE kind = $1 AND ref = $2 AND at >= $3::timestamptz`,
    [work.kind, work.ref, since],
  );
  return rows[0]?.tokens ?? 0;
}

export interface Budget {
  /** US dollars a month, or null for no limit. */
  monthlyUsd: number | null;
  spentUsd: number;
  /** The same, by kind of work, such as design-review, desk-question or model-test. */
  spentOn: Record<string, number>;
  /** The same, by agent, dearest first. Null is a call that wasn't one agent's. */
  spentBy: { agent: string | null; usd: number; calls: number; tokens: number }[];
  /**
   * Design reviews that spent this month and have finished: how many, and what one cost from start
   * to end. One with a call that has no price is left out, or it would look cheaper than it was.
   */
  reviews: { count: number; averageUsd: number | null; mostUsd: number | null };
  /** Tokens on a model with no price here. They aren't in spentUsd. */
  unpricedTokens: number;
  /** none: there's no limit. near: 80% or more is gone. reached: new reviews wait. */
  state: "none" | "ok" | "near" | "reached";
  /** What to tell the administrator, or null when there's nothing to say. */
  message: string | null;
  /** New reviews waiting for the budget now. */
  waiting: number;
  /** When this month began, and when the next one does. */
  from: string;
  until: string;
  setBy: string | null;
  setAt: string | null;
}

const money = (usd: number) =>
  `US$${usd.toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export async function budgetOf(db: Db, orgId: string): Promise<Budget> {
  // One after another, so it can run inside a transaction too.
  const { rows: limits } = await db.query<{ usd: number; set_by: string; set_at: Date }>(
    `SELECT b.monthly_usd::float8 AS usd, p.name AS set_by, b.set_at
         FROM model_budgets b JOIN people p ON p.id = b.set_by WHERE b.org_id = $1`,
    [orgId],
  );
  const { rows: kinds } = await db.query<{ kind: string; usd: number; unpriced: number }>(
    `SELECT kind, COALESCE(sum(cost_usd), 0)::float8 AS usd,
              COALESCE(sum(input_tokens + output_tokens) FILTER (WHERE cost_usd IS NULL), 0)::float8
                AS unpriced
         FROM model_usage WHERE org_id = $1 AND at >= ${MONTH_START} GROUP BY kind ORDER BY kind`,
    [orgId],
  );
  const { rows: agents } = await db.query<Budget["spentBy"][number]>(
    `SELECT agent, COALESCE(sum(cost_usd), 0)::float8 AS usd, count(*)::int AS calls,
              COALESCE(sum(input_tokens + output_tokens), 0)::float8 AS tokens
         FROM model_usage WHERE org_id = $1 AND at >= ${MONTH_START}
        GROUP BY agent ORDER BY usd DESC, agent`,
    [orgId],
  );
  const { rows: reviews } = await db.query<Budget["reviews"]>(
    `SELECT count(*)::int AS count, avg(usd)::float8 AS "averageUsd", max(usd)::float8 AS "mostUsd"
         FROM (SELECT sum(u.cost_usd) AS usd FROM model_usage u
                WHERE u.org_id = $1 AND u.kind = 'design-review'
                  AND NOT EXISTS (SELECT 1 FROM jobs j WHERE j.kind = u.kind AND j.ref = u.ref
                                     AND j.status IN ('queued', 'running'))
                GROUP BY u.ref
               HAVING max(u.at) >= ${MONTH_START} AND count(*) = count(u.cost_usd)) AS each`,
    [orgId],
  );
  const { rows: months } = await db.query<{ from: Date; until: Date; waiting: number }>(
    `SELECT ${MONTH_START} AS from,
              date_trunc('month', ${MONTH_START} + interval '32 days', 'UTC') AS until,
              (SELECT count(*)::int FROM jobs j
                WHERE j.org_id = $1 AND j.status = 'queued' AND ${heldByBudget("j")}) AS waiting`,
    [orgId],
  );
  const { rows: plans } = await db.query<{ on: boolean }>(
    `SELECT ${subscriptionFor("$1")} AS "on"`,
    [orgId],
  );
  const limit = limits[0];
  const month = months[0];
  if (!month) throw new Error("The database gave no month");
  const spentUsd = kinds.reduce((sum, each) => sum + each.usd, 0);
  const monthlyUsd = limit?.usd ?? null;
  const state =
    monthlyUsd === null
      ? "none"
      : plans[0]?.on
        ? "ok"
        : spentUsd >= monthlyUsd
          ? "reached"
          : spentUsd >= monthlyUsd * WARN_AT
            ? "near"
            : "ok";
  const until = new Date(month.until);
  const next = until.toLocaleDateString("en-AU", {
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  });
  const message = {
    none: null,
    ok: null,
    near: `${money(spentUsd)} of this month's ${money(monthlyUsd ?? 0)} is used. New reviews wait once it's all gone.`,
    reached: `This month's ${money(monthlyUsd ?? 0)} is used up, so new reviews wait. They start by themselves on ${next}, or sooner if you raise the budget.`,
  }[state];
  return {
    monthlyUsd,
    spentUsd,
    spentOn: Object.fromEntries(kinds.map((each) => [each.kind, each.usd])),
    spentBy: agents,
    reviews: reviews[0] ?? { count: 0, averageUsd: null, mostUsd: null },
    unpricedTokens: kinds.reduce((sum, each) => sum + each.unpriced, 0),
    state,
    message,
    waiting: month.waiting,
    from: new Date(month.from).toISOString(),
    until: until.toISOString(),
    setBy: limit?.set_by ?? null,
    setAt: limit ? new Date(limit.set_at).toISOString() : null,
  };
}

/** Sets the monthly amount, or takes the limit away with null. */
export const setBudget = (
  db: Db,
  orgId: string,
  monthlyUsd: number | null,
  byId: string,
): Promise<void> =>
  db.transaction(async (tx) => {
    if (monthlyUsd === null) {
      await tx.query("DELETE FROM model_budgets WHERE org_id = $1", [orgId]);
    } else {
      await tx.query(
        `INSERT INTO model_budgets (org_id, monthly_usd, set_by) VALUES ($1, $2, $3)
         ON CONFLICT (org_id) DO UPDATE
           SET monthly_usd = EXCLUDED.monthly_usd, set_by = EXCLUDED.set_by, set_at = now()`,
        [orgId, monthlyUsd, byId],
      );
    }
    await tx.query(
      "INSERT INTO audit_log (actor_id, org_id, action, detail) VALUES ($1, $2, 'models.budget', $3::jsonb)",
      [byId, orgId, JSON.stringify({ monthlyUsd })],
    );
  });

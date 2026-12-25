import { createHash, timingSafeEqual } from "node:crypto";
import type { Hono } from "hono";
import type { AlertKind } from "./alerts.ts";
import type { Config } from "./config.ts";
import type { Db } from "./db.ts";
import { uptime } from "./uptime.ts";

// Numbers for the organisation's own monitoring, in the common text format (docs/monitoring.md).
// They're for the whole install. No name, id or word of a design is in them.

const ALERT_KINDS: readonly AlertKind[] = [
  ...(["queue", "review", "findings", "sign-ins", "backup-admin", "budget"] as const),
];

interface Sample {
  labels?: Record<string, string>;
  value: number;
}

const write = (name: string, help: string, samples: Sample[]) =>
  [
    `# HELP archdesk_${name} ${help}`,
    `# TYPE archdesk_${name} gauge`,
    ...samples.map(({ labels = {}, value }) => {
      // Only our own fixed words are labels: kinds and statuses, which hold no quotes.
      const inside = Object.entries(labels).map(([key, word]) => `${key}="${word}"`);
      return `archdesk_${name}${inside.length ? `{${inside.join(",")}}` : ""} ${String(value)}`;
    }),
  ].join("\n");

export async function metricsText(db: Db): Promise<string> {
  const one = async (sql: string) => (await db.query<{ n: number }>(sql)).rows[0]?.n ?? 0;
  const [jobs, oldest, engines, spent, tokens, open, failures, server, engine] = await Promise.all([
    db.query<{ kind: string; status: string; n: number }>(
      `SELECT kind, status, count(*)::int AS n FROM jobs
        WHERE status IN ('queued', 'running') OR finished_at > now() - interval '1 day'
        GROUP BY kind, status ORDER BY kind, status`,
    ),
    one(
      `SELECT COALESCE(extract(epoch FROM now() - min(queued_at)), 0)::int AS n
         FROM jobs WHERE status = 'queued'`,
    ),
    one(
      "SELECT count(*)::int AS n FROM engine_status WHERE seen_at > now() - interval '30 seconds'",
    ),
    one(
      `SELECT COALESCE(sum(cost_usd), 0)::float8 AS n FROM model_usage
        WHERE at >= date_trunc('month', now(), 'UTC')`,
    ),
    one(
      `SELECT COALESCE(sum(input_tokens + output_tokens), 0)::float8 AS n FROM model_usage
        WHERE at >= date_trunc('month', now(), 'UTC')`,
    ),
    db.query<{ kind: string; n: number }>(
      `SELECT kind, count(*)::int AS n FROM alerts
        WHERE closed_at IS NULL AND handled_at IS NULL GROUP BY kind`,
    ),
    one("SELECT count(*)::int AS n FROM sign_in_failures WHERE at > now() - interval '1 hour'"),
    uptime(db, "server"),
    uptime(db, "engine"),
  ]);
  const up = [
    { labels: { part: "server" }, value: server.percent },
    { labels: { part: "engine" }, value: engine.percent },
  ].flatMap(({ labels, value }) => (value === null ? [] : [{ labels, value: value / 100 }]));
  return `${[
    write(
      "jobs",
      "Jobs waiting or running now, and those that ended in the last day.",
      jobs.rows.map(({ kind, status, n }) => ({ labels: { kind, status }, value: n })),
    ),
    write("queue_oldest_seconds", "How long the longest wait in the queue is.", [
      { value: oldest },
    ]),
    write("engines", "Review engines that checked in within 30 seconds.", [{ value: engines }]),
    write("month_cost_usd", "What AI models cost this month, in US dollars.", [{ value: spent }]),
    write("month_tokens", "Tokens AI models used this month.", [{ value: tokens }]),
    write(
      "alerts_open",
      "Alerts open and not handled.",
      ALERT_KINDS.map((kind) => ({
        labels: { kind },
        value: open.rows.find((row) => row.kind === kind)?.n ?? 0,
      })),
    ),
    write("sign_in_failures_hour", "Failed sign-ins in the last hour.", [{ value: failures }]),
    write("uptime_ratio", "Minutes up in the last 30 days, from 0 to 1.", up),
  ].join("\n")}\n`;
}

const digest = (text: string) => createHash("sha256").update(text).digest();

/**
 * Adds /metrics when there's a token for it. It's outside /api, so the web app's own server never
 * passes it on. With no token the address isn't there.
 */
export function metrics(app: Hono, config: Config, db: Db): void {
  const token = config.METRICS_TOKEN;
  if (!token) return;
  app.get("/metrics", async (c) => {
    // Compared as fingerprints of one length, so the time it takes gives nothing away.
    const given = /^Bearer (.+)$/.exec(c.req.header("Authorization") ?? "")?.[1] ?? "";
    if (!timingSafeEqual(digest(given), digest(token))) {
      return c.text("Send the metrics token.\n", 401, { "WWW-Authenticate": "Bearer" });
    }
    return c.text(await metricsText(db), 200, {
      "Content-Type": "text/plain; version=0.0.4; charset=utf-8",
      "Cache-Control": "no-store",
    });
  });
}

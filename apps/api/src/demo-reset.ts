import type { Config } from "./config.ts";
import type { Db } from "./db.ts";
import type { FileStore } from "./files.ts";
import { DEMO_ORG, startEmpty } from "./seed.ts";

// Takes a demo back to its first day: three people, and nothing connected, published, submitted or
// signed. Signed records and the audit log can't be changed anywhere else, so this is the one place
// that lifts that, and its route is only there in a DEMO (work-routes.ts). A real install has none.

/** About this server, not about the work on it. Signed-out sessions stay signed out. */
const KEPT = [
  "schema_migrations",
  "data_keys",
  "engine_status",
  "heartbeats",
  "daily_jobs",
  "backup_checks",
  "ended_sessions",
];

export class ResetRefused extends Error {}

export async function resetDemo(
  config: Pick<Config, "DEMO" | "DEMO_COMPANY">,
  db: Db,
  files: FileStore,
  by: { id: string; name: string },
): Promise<void> {
  if (!config.DEMO) throw new ResetRefused("Only a demo can be reset.");
  await db.transaction(async (tx) => {
    const { rows } = await tx.query<{ name: string }>(
      `SELECT quote_ident(tablename) AS name FROM pg_tables
        WHERE schemaname = 'public' AND NOT (tablename = ANY($1)) ORDER BY tablename`,
      [KEPT],
    );
    const tables = rows.map((row) => row.name);
    // Everyone else waits until this is done, and a wait that's too long gives up with nothing lost.
    await tx.exec("SET LOCAL lock_timeout = '10s'");
    await tx.exec(`LOCK TABLE ${tables.join(", ")} IN ACCESS EXCLUSIVE MODE`);
    const other = await tx.query("SELECT 1 FROM organisations WHERE id <> $1", [DEMO_ORG.id]);
    if (other.rows.length) throw new ResetRefused("There's a real organisation here.");
    const busy = await tx.query("SELECT 1 FROM jobs WHERE status = 'running' LIMIT 1");
    if (busy.rows.length) {
      throw new ResetRefused("The agents are working. Try again when they've finished.");
    }
    const each = (what: string) =>
      tx.exec(tables.map((table) => `ALTER TABLE ${table} ${what} TRIGGER USER;`).join("\n"));
    await each("DISABLE");
    await tx.exec(`TRUNCATE ${tables.join(", ")} RESTART IDENTITY`);
    await each("ENABLE");
    // The next design is D-0001 again. These belong to no table, so the line above leaves them.
    const counters = await tx.query<{ name: string }>(
      "SELECT quote_ident(sequencename) AS name FROM pg_sequences WHERE schemaname = 'public'",
    );
    for (const { name } of counters.rows) await tx.exec(`ALTER SEQUENCE ${name} RESTART`);
    await startEmpty(tx, config.DEMO_COMPANY);
    await tx.query(
      `INSERT INTO audit_log (actor_id, org_id, action, detail)
       VALUES ((SELECT id FROM people WHERE id = $1), $2, 'demo.reset', $3::jsonb)`,
      [by.id, DEMO_ORG.id, JSON.stringify({ by: by.name })],
    );
  });
  const now = new Date();
  const old = await files.olderThan(DEMO_ORG.id, now);
  await Promise.all(old.map((sha256) => files.remove(DEMO_ORG.id, sha256, now)));
}

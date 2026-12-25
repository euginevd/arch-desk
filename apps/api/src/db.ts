import { readdir, readFile } from "node:fs/promises";
import pg from "pg";
import { failureOf, log } from "./log.ts";
import { openRows, sealParams, type Vault } from "./vault.ts";

// The database, behind one small interface so the API runs on Postgres and the tests run on
// an in-process Postgres (PGlite) with the same SQL. Every query is parameterised. A parameter
// marked secret (vault.ts) is sealed on its way in, and opened on its way out.
export interface Db {
  // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- the caller names its row type
  query<T>(sql: string, params?: unknown[]): Promise<{ rows: T[] }>;
  /** Runs a script of several statements, such as a migration. No parameters. */
  exec(sql: string): Promise<void>;
  /** Runs work in one transaction: all of it lands, or none of it. */
  transaction<T>(work: (db: Db) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

export interface DbOptions {
  vault?: Vault | null;
  /** How to check the database's certificate, or false for one on this machine (db-tls.ts). */
  ssl?: pg.PoolConfig["ssl"];
}

export function postgres(url: string, { vault = null, ssl = false }: DbOptions = {}): Db {
  const pool = new pg.Pool({ connectionString: url, max: 10, ssl });
  // An idle connection the database dropped, as in a restart. The next query opens another, and
  // without this the process would stop.
  pool.on("error", (error) => {
    log("database-connection-lost", failureOf(error));
  });
  const wrap = (client: pg.Pool | pg.PoolClient): Omit<Db, "transaction" | "close"> => ({
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- the caller names its row type
    async query<T>(sql: string, params: unknown[] = []) {
      const result = await client.query(sql, sealParams(vault, params));
      return { rows: openRows(vault, result.rows as T[]) };
    },
    async exec(sql: string) {
      // No parameters: the simple protocol, which runs several statements in one go.
      await client.query(sql);
    },
  });
  return {
    ...wrap(pool),
    async transaction(work) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const inner: Db = {
          ...wrap(client),
          transaction: (nested) => nested(inner),
          close: () => Promise.resolve(),
        };
        const result = await work(inner);
        await client.query("COMMIT");
        return result;
      } catch (error) {
        // The first error is the one worth knowing, so a rollback that fails too stays quiet.
        await client.query("ROLLBACK").catch(() => undefined);
        throw error;
      } finally {
        client.release();
      }
    },
    close: () => pool.end(),
  };
}

const MIGRATIONS = new URL("../migrations/", import.meta.url);

/**
 * A migration says this on a line of its own when the version of the app before it can still run
 * on the database it leaves, because it only adds something the old code never looks at. Without
 * the line, going back means restoring the backup from before the upgrade (docs/releases.md).
 */
const GOES_BACK = /^-- goes-back: yes$/m;

/**
 * Applies each numbered migration once, in order, each in its own transaction. A database that a
 * newer version has changed stops this one, unless each change says this one can still run on it.
 * `demo` is whether the demo is on. Its made-up people can be moved without asking an admin.
 */
export async function migrate(db: Db, demo = false): Promise<string[]> {
  await db.query(
    "CREATE TABLE IF NOT EXISTS schema_migrations (version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())",
  );
  await db.query(
    "ALTER TABLE schema_migrations ADD COLUMN IF NOT EXISTS goes_back boolean NOT NULL DEFAULT false",
  );
  const { rows } = await db.query<{ version: string; goes_back: boolean }>(
    "SELECT version, goes_back FROM schema_migrations ORDER BY version",
  );
  const done = new Set(rows.map((row) => row.version));
  const files = (await readdir(MIGRATIONS)).filter((name) => /^\d{3}_.+\.sql$/.test(name)).sort();
  const newer = rows.filter((row) => !files.includes(row.version) && !row.goes_back);
  if (newer.length) {
    throw new Error(
      `A newer version of arch-desk has changed this database (${newer.map((row) => row.version).join(", ")}), ` +
        "and this version can't run on it. Start the newer version again, or restore the backup " +
        "from before the upgrade. See docs/releases.md.",
    );
  }
  const applied: string[] = [];
  for (const file of files) {
    if (done.has(file)) continue;
    const sql = await readFile(new URL(file, MIGRATIONS), "utf8");
    const made = await db.transaction(async (tx) => {
      // Two servers can start at once. The second waits here, then sees it's done.
      await tx.query("SELECT pg_advisory_xact_lock(hashtext('arch-desk/migrate'))");
      const { rows: already } = await tx.query(
        "SELECT 1 FROM schema_migrations WHERE version = $1",
        [file],
      );
      if (already.length) return false;
      await tx.query("SELECT set_config('arch_desk.demo', $1, true)", [demo ? "on" : "off"]);
      await tx.exec(sql);
      await tx.query("INSERT INTO schema_migrations (version, goes_back) VALUES ($1, $2)", [
        file,
        GOES_BACK.test(sql),
      ]);
      return true;
    });
    if (made) applied.push(file);
  }
  return applied;
}

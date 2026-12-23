import { readdir, readFile } from "node:fs/promises";
import pg from "pg";
import { safeError } from "./safe-error.ts";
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
    console.error("A database connection was lost", safeError(error));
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

/** Applies each numbered migration once, in order, each in its own transaction. */
export async function migrate(db: Db): Promise<string[]> {
  await db.query(
    "CREATE TABLE IF NOT EXISTS schema_migrations (version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())",
  );
  const done = new Set(
    (await db.query<{ version: string }>("SELECT version FROM schema_migrations")).rows.map(
      (row) => row.version,
    ),
  );
  const files = (await readdir(MIGRATIONS)).filter((name) => /^\d{3}_.+\.sql$/.test(name)).sort();
  const applied: string[] = [];
  for (const file of files) {
    if (done.has(file)) continue;
    const sql = await readFile(new URL(file, MIGRATIONS), "utf8");
    await db.transaction(async (tx) => {
      await tx.exec(sql);
      await tx.query("INSERT INTO schema_migrations (version) VALUES ($1)", [file]);
    });
    applied.push(file);
  }
  return applied;
}

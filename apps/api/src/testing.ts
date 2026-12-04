import { PGlite } from "@electric-sql/pglite";
import type { Db } from "./db.js";
import { migrate } from "./db.js";
import { seedDemo } from "./seed.js";

// A fresh in-process Postgres for each test that needs one: migrated and seeded, the same SQL
// as production.
export function pglite(): Db {
  const pg = new PGlite();
  const wrap = (client: Pick<PGlite, "query" | "exec">): Pick<Db, "query" | "exec"> => ({
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- the caller names its row type
    async query<T>(sql: string, params: unknown[] = []) {
      const result = await client.query<T>(sql, params);
      return { rows: result.rows };
    },
    async exec(sql: string) {
      await client.exec(sql);
    },
  });
  const db: Db = {
    ...wrap(pg),
    transaction: (work) =>
      pg.transaction((tx) => {
        const inner: Db = {
          ...wrap(tx),
          transaction: (nested) => nested(inner),
          close: () => Promise.resolve(),
        };
        return work(inner);
      }),
    close: () => pg.close(),
  };
  return db;
}

export async function testDb(): Promise<Db> {
  const db = pglite();
  await migrate(db);
  await seedDemo(db);
  return db;
}

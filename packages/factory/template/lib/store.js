import { DatabaseSync } from "node:sqlite";

/** Keeps the app's records in one file, on an encrypted disk. Every value goes in as a parameter. */
export function fileStore(path) {
  const db = new DatabaseSync(path);
  db.exec(
    "CREATE TABLE IF NOT EXISTS record (kind TEXT, id TEXT, value TEXT NOT NULL, PRIMARY KEY (kind, id)) STRICT",
  );
  const one = db.prepare("SELECT value FROM record WHERE kind = ? AND id = ?");
  const all = db.prepare("SELECT id, value FROM record WHERE kind = ? ORDER BY rowid");
  const add = db.prepare("INSERT INTO record VALUES (?, ?, ?) ON CONFLICT DO NOTHING");
  const set = db.prepare(
    "INSERT INTO record VALUES (?, ?, ?) ON CONFLICT (kind, id) DO UPDATE SET value = excluded.value",
  );
  const gone = db.prepare("DELETE FROM record WHERE kind = ? AND id = ?");
  return {
    get: async (kind, id) => {
      const row = one.get(kind, id);
      return row ? JSON.parse(row.value) : undefined;
    },
    list: async (kind) => all.all(kind).map(({ id, value }) => ({ id, value: JSON.parse(value) })),
    insert: async (kind, id, value) => add.run(kind, id, JSON.stringify(value)).changes === 1,
    put: async (kind, id, value) => void set.run(kind, id, JSON.stringify(value)),
    remove: async (kind, id) => gone.run(kind, id).changes === 1,
  };
}

// Designs and records are encrypted when stored (docs/security.md 4): what's really in the database
// and on the disk, what opens it, and what happens without the key.
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { PGlite } from "@electric-sql/pglite";
import * as good from "@arch-desk/schemas/samples";
import { afterEach, describe, expect, it } from "vitest";
import type { Db } from "./db.ts";
import { type Decision, designs, sha256 } from "./designs.ts";
import { folderStore } from "./files.ts";
import { pglite, TEST_VAULT, testPg } from "./testing.ts";
import { sampleRules } from "./testing-designs.ts";
import { engine, workApp } from "./testing-work.ts";
import { CantOpen, checkDataKey, secret, secretJson, vault } from "./vault.ts";

const ORG = "financial-group";
const KEY = "a key of thirty-two letters or so";
const OTHER = "another key, just as long as the first";

let pg: PGlite | undefined;
afterEach(async () => {
  await pg?.close();
  pg = undefined;
});
async function start(keys = TEST_VAULT as typeof TEST_VAULT | null): Promise<Db> {
  pg = await testPg();
  const db = pglite(pg, keys);
  await sampleRules(db, ORG);
  return db;
}
/** Everything in the database, as someone with a copy of it would read it. */
async function dump(): Promise<string> {
  const tables = await pg?.query<{ name: string }>(
    "SELECT tablename AS name FROM pg_tables WHERE schemaname = 'public'",
  );
  const all: string[] = [];
  for (const { name } of tables?.rows ?? []) {
    const found = await pg?.query<{ row: string }>(
      `SELECT row_to_json(t)::text AS row FROM ${name} t`,
    );
    all.push(...(found?.rows ?? []).map(({ row }) => row));
  }
  return all.join("\n");
}

describe("a sealed value", () => {
  it("opens with its key, and is different each time", () => {
    const keys = vault(KEY);
    const [one, two] = [keys.seal("Names go overseas."), keys.seal("Names go overseas.")];
    expect(one).not.toBe(two);
    expect(one).not.toContain("Names");
    expect(keys.open(one)).toBe("Names go overseas.");
  });

  it("doesn't open once it's changed, and never says what was in it", () => {
    const keys = vault(KEY);
    const sealed = keys.seal("Names go overseas.");
    const cut = `${sealed.slice(0, -6)}AAAA==`;
    expect(() => keys.open(cut)).toThrow(CantOpen);
    // Words can't be passed off as a list or an object.
    expect(() => keys.open(sealed.replace(".t.", ".j."))).toThrow(CantOpen);
  });

  it("leaves alone words that only look sealed", () => {
    for (const words of ["sealed.v1.t.000000000000.AAAA", "sealed.v1.", "sealed.v1.t"]) {
      expect(vault(KEY).open(words)).toBe(words);
    }
  });

  it("opens with an older key after a change, and new ones use the new key", () => {
    const old = vault(KEY).seal("Kept from before.");
    const now = vault(OTHER, [KEY]);
    expect(now.open(old)).toBe("Kept from before.");
    expect(vault(KEY).open(now.seal("New."))).not.toBe("New.");
  });
});

describe("the database", () => {
  it("holds none of a design's words, from intake to the signed record", async () => {
    const db = await start();
    const app = workApp(db);
    const text = `${good.design.text}\n\n## Notes\n\nThe zebra ledger is copied nightly.`;
    const { id } = await designs(db).submit(
      ORG,
      { name: "Case summaries", teamId: "claims", aiSystem: true },
      { ...good.design, text, missing: [], files: [], byId: "p-tom" },
    );
    const review = await designs(db).startReview(ORG, id, 1, good.review.rules);
    const loop = engine(db, () => ({}));
    await loop.idle();
    await loop.close();
    const decision = (await designs(db).decisions(ORG))[0];
    expect(decision?.reviewId).toBe(review.id);
    const signed = await app.call<Decision>(
      "p-alex",
      "POST",
      `/decisions/${decision?.record.id ?? ""}/decide`,
      { result: "approve", reasons: "The walrus plan holds.", conditions: [] },
    );
    expect(signed.status).toBe(200);
    const wrote = await app.call("p-tom", "POST", `/designs/${id}/messages`, {
      words: "The heron plan is next.",
    });
    expect(wrote.status).toBe(201);

    const stored = await dump();
    expect(stored).toContain("sealed.v1.");
    for (const words of ["zebra ledger", "walrus plan", "heron plan", signed.body.record.summary]) {
      expect(stored, words).not.toContain(words);
    }
    expect((await app.call("p-tom", "GET", `/designs/${id}/messages`)).text).toContain(
      "heron plan",
    );
    // The app reads it all back, and the fingerprints are of the words themselves.
    expect((await designs(db).version(ORG, id))?.sha256).toBe(sha256(text));
    const pack = await app.call("p-alex", "GET", `/decisions/${signed.body.record.id}/pack`);
    expect(pack.text).toContain("zebra ledger");
    // Quoting and searching still work on what's sealed and what isn't.
    const found = await app.call<Decision[]>("p-alex", "GET", "/decisions?words=summaries");
    expect(found.body).toHaveLength(1);
  });

  it("still opens what was saved before there was a key", async () => {
    const plain = await start(null);
    const { id } = await designs(plain).submit(
      ORG,
      { name: "Older", teamId: "claims", aiSystem: false },
      { ...good.design, missing: [], files: [], byId: "p-tom" },
    );
    expect(await dump()).toContain("a model hosted overseas");
    if (!pg) throw new Error("No database");
    const now = pglite(pg, vault(KEY));
    await checkDataKey(now, vault(KEY));
    expect((await designs(now).version(ORG, id))?.text).toBe(good.design.text);
  });

  it("keeps a sealed list a list, and leaves what a query reads", async () => {
    const db = await start();
    await db.exec("CREATE TABLE t (list jsonb CHECK (jsonb_typeof(list) = 'array'), words text)");
    await db.query("INSERT INTO t VALUES ($1::jsonb, $2)", [
      secretJson([{ rules: ["STD-901"], focus: "The zebra" }], ["rules"]),
      secret("The walrus"),
    ]);
    const { rows } = await db.query<{ rule: string }>("SELECT list->0->'rules'->>0 AS rule FROM t");
    expect(rows[0]?.rule).toBe("STD-901");
    expect(await dump()).not.toMatch(/zebra|walrus/);
    expect((await db.query("SELECT * FROM t")).rows).toEqual([
      { list: [{ rules: ["STD-901"], focus: "The zebra" }], words: "The walrus" },
    ]);
  });
});

describe("a lost or changed key", () => {
  it("stops the server at start, before anything is shown or saved", async () => {
    const db = await start();
    await checkDataKey(db, vault(KEY));
    await checkDataKey(db, vault(KEY));
    await expect(checkDataKey(db, null)).rejects.toThrow(/DATA_KEY that isn't set/);
    await expect(checkDataKey(db, vault(OTHER))).rejects.toThrow(/nobody can open them again/);
    await checkDataKey(db, vault(OTHER, [KEY]));
    // From here both are needed.
    await expect(checkDataKey(db, vault(OTHER))).rejects.toThrow(/DATA_KEY/);
  });
});

describe("an uploaded file", () => {
  it("is sealed on the disk, and older ones still open", async () => {
    const dir = await mkdtemp(join(tmpdir(), "arch-desk-files-"));
    try {
      const bytes = new TextEncoder().encode("The zebra ledger");
      const before = await folderStore(dir).put(ORG, bytes);
      const files = folderStore(dir, vault(KEY));
      expect(await files.get(ORG, before.sha256)).toEqual(Buffer.from(bytes));

      const kept = await files.put(ORG, bytes);
      expect(kept).toEqual(before);
      const [name = ""] = await readdir(join(dir, ORG));
      const stored = await readFile(join(dir, ORG, name));
      expect(stored.includes("zebra")).toBe(false);
      expect(await files.get(ORG, kept.sha256)).toEqual(Buffer.from(bytes));
      await expect(folderStore(dir, vault(OTHER)).get(ORG, kept.sha256)).rejects.toThrow(CantOpen);
      await expect(folderStore(dir).get(ORG, kept.sha256)).rejects.toThrow(/has changed/);

      stored[stored.length - 1] = (stored.at(-1) ?? 0) ^ 1;
      await writeFile(join(dir, ORG, name), stored);
      await expect(files.get(ORG, kept.sha256)).rejects.toThrow(CantOpen);
    } finally {
      await rm(dir, { recursive: true });
    }
  });
});

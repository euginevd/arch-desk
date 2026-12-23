// Searching inside designs: who finds what, what stays sealed, and what a search never leaves behind.
import type { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "./db.ts";
import { designSearch, MOST_FOUND, type SearchAnswer } from "./design-search.ts";
import { LIMITS } from "./limits.ts";
import { pglite, testPg } from "./testing.ts";
import { sampleRules } from "./testing-designs.ts";
import { workApp } from "./testing-work.ts";
import { findWorker } from "./workers.ts";

const ORG = "health-assist";
const TEXT = (place: string) => `## Summary

It reads claim photos.

## Diagram

Phone to reader.

## Data

| What it is | How sensitive |
| --- | --- |
| Photos | Restricted |

|  |  |
| --- | --- |
| Anything stored or read overseas | ${place} |

## Systems

Claims system.
`;

let pg: PGlite;
let db: Db;
let app: ReturnType<typeof workApp>;
beforeEach(async () => {
  pg = await testPg();
  db = pglite(pg);
  app = workApp(db);
  await sampleRules(db, ORG);
  await db.query(
    "INSERT INTO people (id, name, email) VALUES ('p-ana', 'Ana Silva', 'ana@example.org')",
  );
  await db.query(`INSERT INTO person_roles VALUES ('p-ana', '${ORG}', 'project_team')`);
  await db.query(
    `INSERT INTO project_teams (id, org_id, name) VALUES ('rooms', '${ORG}', 'Rooms')`,
  );
  await db.query("INSERT INTO project_team_members VALUES ('rooms', 'p-ana')");
});
afterEach(() => db.close());

const search = (person: string, words: unknown) =>
  app.call<SearchAnswer>(person, "POST", "/designs/search", { words });
const names = async (person: string, words: string) =>
  (await search(person, words)).body.found.map((each) => each.name).sort();

describe("a search", () => {
  it("finds a team's own designs, and every team's for a named architect", async () => {
    await app.send("p-tom", TEXT("Yes, backups in Dublin"), { name: "Claim photos" });
    await app.send("p-ana", TEXT("Yes, a mirror in Dublin"), { name: "Room bookings" });
    expect(await names("p-tom", "Dublin")).toEqual(["Claim photos"]);
    expect(await names("p-ana", "dublin")).toEqual(["Room bookings"]);
    expect(await names("p-alex", "Dublin")).toEqual(["Claim photos", "Room bookings"]);
    // Nothing hints that there's another one.
    const { body } = await search("p-tom", "Dublin mirror");
    expect(body).toEqual({ found: [], leftOut: 0, searched: 1, textGone: 0 });
  });

  it("is refused for someone who can't open designs", async () => {
    await app.send("p-tom", TEXT("Dublin"));
    for (const person of ["p-jordan", "p-mei", "p-sam"]) {
      expect((await search(person, "Dublin")).status, person).toBe(403);
    }
  });

  it("looks in the latest version, and says where the words are", async () => {
    const first = await app.send("p-tom", TEXT("Yes, Dublin"));
    await db.query("UPDATE design_reviews SET status = 'stopped'");
    await app.send("p-tom", TEXT("No"), { to: first.id });
    expect(await names("p-tom", "Dublin")).toEqual([]);
    const { body } = await search("p-tom", "restricted");
    expect(body.found[0]).toMatchObject({
      version: 2,
      hits: [{ heading: "Data", snippet: expect.stringContaining("Restricted") as string }],
    });
  });

  it("leaves nothing readable in the database, and nothing of what was asked", async () => {
    await app.send("p-tom", TEXT("Yes, Dublin"));
    await search("p-tom", "Dublin quokka");
    const { rows } = await pg.query<{ name: string }>(
      "SELECT table_name AS name FROM information_schema.tables WHERE table_schema = 'public'",
    );
    for (const { name } of rows) {
      const { rows: held } = await pg.query(`SELECT * FROM "${name}"`);
      expect(JSON.stringify(held), name).not.toMatch(/dublin|quokka/i);
    }
  });

  it("says how many have had their text deleted", async () => {
    await app.send("p-tom", TEXT("Dublin"));
    await db.query("UPDATE design_reviews SET status = 'sent-back'");
    await db.query(
      "UPDATE design_versions SET body = '', parts = '{}', steering = '[]', text_deleted_at = now()",
    );
    expect((await search("p-tom", "Dublin")).body).toMatchObject({
      found: [],
      searched: 0,
      textGone: 1,
    });
  });

  it("stops at twenty, and says how many more there were", async () => {
    const worker = await findWorker(db, "p-tom");
    if (!worker) throw new Error("No such person");
    for (let i = 0; i < MOST_FOUND + 3; i++) {
      await db.query(
        `WITH made AS (INSERT INTO designs (org_id, team_id, name, ai_system)
           VALUES ($1, 'claims', 'Kiosk', false) RETURNING id)
         INSERT INTO design_versions (design_id, version, org_id, stage, source, parts, body, sha256, submitted_by)
         SELECT id, 1, $1, 'design', '{"kind":"document","files":[]}', '{}', 'A kiosk.', $2, 'p-tom' FROM made`,
        [ORG, "0".repeat(64)],
      );
    }
    const found = await designSearch(db).find(worker, "kiosk");
    expect(found.found).toHaveLength(MOST_FOUND);
    expect(found.leftOut).toBe(3);
  });

  it("checks what's asked, and has a limit", async () => {
    expect((await search("p-tom", "")).status).toBe(400);
    expect((await search("p-tom", "a".repeat(201))).status).toBe(400);
    await db.query("INSERT INTO limit_counts (name, who, count) VALUES ('searches', 'p-tom', $1)", [
      LIMITS.searches.each,
    ]);
    expect((await search("p-tom", "Dublin")).status).toBe(429);
  });
});

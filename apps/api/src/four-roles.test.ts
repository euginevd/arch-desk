// Migration 129: the five older roles go. It runs here on a database put back to how it was before.
import { afterEach, beforeEach, expect, it } from "vitest";
import { type Db, migrate } from "./db.ts";
import { enrol } from "./enrol.ts";
import { DEMO_ORG, startEmpty } from "./seed.ts";
import { pglite } from "./testing.ts";

let db: Db;
beforeEach(async () => {
  db = pglite();
  await migrate(db);
  await db.query("DELETE FROM schema_migrations WHERE version = '129_four_roles.sql'");
  await db.exec(`ALTER TABLE person_roles DROP CONSTRAINT person_roles_role_check,
    ADD CONSTRAINT person_roles_role_check CHECK (role <> '')`);
});
afterEach(() => db.close());

const roles = async () => {
  const { rows } = await db.query<{ who: string }>(
    "SELECT person_id || ' ' || role AS who FROM person_roles ORDER BY 1",
  );
  return rows.map((row) => row.who);
};
/** These people, with exactly these roles. */
async function holding(orgId: string, people: Record<string, string[]>) {
  for (const [id, held] of Object.entries(people)) {
    await db.query(
      "INSERT INTO people (id, name, email) VALUES ($1, $1, $1) ON CONFLICT DO NOTHING",
      [id],
    );
    await db.query("DELETE FROM person_roles WHERE person_id = $1", [id]);
    for (const role of held) {
      await db.query("INSERT INTO person_roles (person_id, org_id, role) VALUES ($1, $2, $3)", [
        ...[id, orgId, role],
      ]);
    }
  }
}
const real = async () => {
  await enrol(db, { email: "sky@example.org", name: "Sky", company: "Example" });
  await db.query("DELETE FROM person_roles");
  return "workspace";
};

it("moves everyone in a demo to the nearest of the four, and keeps their names", async () => {
  await startEmpty(db);
  // Roles that came later (133 to 136), so nobody had one back then.
  await db.query(
    "DELETE FROM person_roles WHERE role IN ('requester', 'sponsor', 'analyst', 'project_manager', 'delivery_lead')",
  );
  // The oldest demo's organisation. A demo from back then had another id.
  await db.query(
    "INSERT INTO organisations (id, name) VALUES ('bank-assist', 'Bank Assist (sample)')",
  );
  await holding("bank-assist", {
    "p-grace": ["chief_architect"],
    "p-jordan": ["administrator", "operator", "chief_architect"],
    "p-omar": ["operator"],
    "p-noah": ["reviewer"],
    "p-mei": ["rules_owner"],
    "p-nia": ["risk_audit"],
    "p-kai": ["operator"],
  });
  expect(await migrate(db, true)).toEqual(["129_four_roles.sql"]);
  expect(await roles()).toEqual([
    ...["p-alex named_architect", "p-grace lead_reviewer", "p-jordan administrator"],
    ...["p-kai administrator", "p-mei lead_reviewer", "p-nia lead_reviewer"],
    ...["p-noah named_architect", "p-priya named_architect", "p-tom project_team"],
  ]);
  expect((await db.query("SELECT 1 FROM people WHERE id = 'p-omar'")).rows).toHaveLength(1);
  const log = await db.query("SELECT 1 FROM audit_log WHERE action = 'demo.four-roles'");
  expect(log.rows).toHaveLength(1);
});

it("stops a real install, lists who's left, and changes nothing until an admin chooses", async () => {
  const org = await real();
  const before = {
    Ana: ["chief_architect", "administrator", "operator"],
    Ben: ["named_architect"],
    Col: ["rules_owner", "risk_audit"],
    Dee: ["operator"],
  };
  await holding(org, before);
  await db.query("INSERT INTO work_logins (tenant, subject, person_id) VALUES ('t', 's', 'Dee')");
  const held = await roles();
  // The demo being on by mistake moves nobody in a real organisation.
  for (const demo of [false, true]) {
    await expect(migrate(db, demo)).rejects.toThrow(
      "These people still have a role that this version doesn't have: Ana (Architect); " +
        "Col (Risk and audit, Rules owner); Dee (Operator, from their work login). Start the version before",
    );
    expect(await roles()).toEqual(held);
  }
  // Reviewer and Architect together were all that a lead reviewer is.
  await holding(org, {
    Ana: ["administrator", "operator"],
    Col: ["named_architect", "chief_architect", "risk_audit"],
    Dee: ["administrator"],
  });
  expect(await migrate(db)).toEqual(["129_four_roles.sql"]);
  expect(await roles()).toEqual([
    ...["Ana administrator", "Ben named_architect", "Col lead_reviewer", "Dee administrator"],
  ]);
});

it("lets nobody be given an old role after that", async () => {
  const org = await real();
  await migrate(db);
  await expect(holding(org, { Ana: ["operator"] })).rejects.toThrow(/person_roles_role_check/);
});

it("stops a database that began as a demo, once the demo is off", async () => {
  await startEmpty(db);
  await holding(DEMO_ORG.id, { "p-mei": ["rules_owner"] });
  await expect(migrate(db)).rejects.toThrow(/p-mei \(Rules owner\)/);
});

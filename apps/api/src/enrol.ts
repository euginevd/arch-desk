/**
 * Makes a one-time link to add a passkey, run on the server:
 *
 *   docker compose --env-file .env -f deploy/container/compose.yml exec web node src/enrol.ts --email you@example.org --name "Your Name" --company "Your Company"
 *   npm run enrol -- --email you@example.org --name "Your Name" --company "Your Company"     (from apps/api, local)
 *
 * The first time, it sets up the workspace and adds the person as its administrator. They add
 * everyone else in Settings. Later, it makes a new link for someone who's already in, such as an
 * administrator who lost their device. The link works once, for 24 hours. Only someone with a shell
 * on the server can run this, which is what makes the first passkey safe to add.
 */
import { randomBytes } from "node:crypto";
import { loadConfig } from "./config.ts";
import { readSecretFiles } from "./secret-files.ts";
import { type Db, migrate, postgres } from "./db.ts";
import { databaseTls } from "./db-tls.ts";
import { ENROL_HOURS, passkeyData } from "./passkeys.ts";
import { vaultFrom } from "./vault.ts";
import { findWorker } from "./workers.ts";

export interface EnrolInput {
  email: string;
  name?: string | undefined;
  /** The workspace's name, the first time. */
  company?: string | undefined;
}

/** The link's token and who it's for, or what's missing. */
export async function enrol(
  db: Db,
  { email, name, company }: EnrolInput,
): Promise<{ name: string; token: string } | { problem: string }> {
  return db.transaction(async (tx) => {
    const passkeys = passkeyData(tx);
    const known = await tx.query<{ id: string }>("SELECT id FROM people WHERE lower(email) = $1", [
      email,
    ]);
    const worker = known.rows[0] ? await findWorker(tx, known.rows[0].id) : null;
    if (worker?.workLogin) {
      return {
        problem: `${worker.name} signs in with their work login, so there's no link to make.`,
      };
    }
    if (worker) return { name: worker.name, token: (await passkeys.enrol(worker, null)).token };

    // Someone new only gets in this way when there's nobody to let them in from Settings.
    // One who uses a work login doesn't count: this is the way back in when the provider isn't there.
    const admins = await tx.query(
      `SELECT 1 FROM person_roles r WHERE r.role = 'administrator'
          AND NOT EXISTS (SELECT 1 FROM work_logins w WHERE w.person_id = r.person_id) LIMIT 1`,
    );
    if (admins.rows.length) {
      return { problem: `${email} has no access. An admin can add them in People and roles.` };
    }
    if (!name) return { problem: `No one has the email ${email} yet. Add --name "Their Name".` };

    const orgs = await tx.query<{ id: string }>("SELECT id FROM organisations ORDER BY id LIMIT 1");
    let orgId = orgs.rows[0]?.id;
    if (!orgId) {
      if (!company) return { problem: 'There\'s no workspace yet. Add --company "Your Company".' };
      orgId = "workspace";
      await tx.query("INSERT INTO organisations (id, name) VALUES ($1, $2)", [orgId, company]);
    }
    const id = known.rows[0]?.id ?? `p-${randomBytes(6).toString("hex")}`;
    await tx.query(
      `INSERT INTO people (id, name, email) VALUES ($1, $2, $3)
       ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name`,
      [id, name, email],
    );
    // The first person runs all of it. They give the other two roles to people in People and roles,
    // and another admin takes them off this one: nobody changes their own.
    const roles = ["chief_architect", "administrator", "operator"];
    await tx.query(
      `INSERT INTO person_roles (person_id, org_id, role)
       SELECT $1, $2, unnest($3::text[]) ON CONFLICT DO NOTHING`,
      [id, orgId, roles],
    );
    const detail = { person: id, roles, via: "enrol command" };
    await passkeys.audit({ orgId, actorId: null }, "person.add", detail);
    return { name, token: (await passkeys.enrol({ id, orgId }, null)).token };
  });
}

if (import.meta.main) {
  const arg = (name: string) => {
    const at = process.argv.indexOf(`--${name}`);
    return at >= 0 ? process.argv[at + 1]?.trim() : undefined;
  };
  const email = arg("email")?.toLowerCase();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    console.error('Give an email: --email you@example.org [--name "Your Name"]');
    process.exit(2);
  }
  readSecretFiles();
  const config = loadConfig(process.env);
  const db = postgres(config.DATABASE_URL, {
    vault: vaultFrom(config),
    ssl: databaseTls(config),
  });
  try {
    await migrate(db);
    const made = await enrol(db, { email, name: arg("name"), company: arg("company") });
    if ("problem" in made) {
      console.error(made.problem);
      process.exitCode = 2;
    } else {
      const origin = config.WEB_ORIGINS[0] ?? "http://localhost:5173";
      console.log(
        `\nA passkey link for ${made.name}, good once and for ${String(ENROL_HOURS)} hours:\n`,
      );
      console.log(`  ${origin}/sign-in#/enrol/${made.token}\n`);
    }
  } finally {
    await db.close();
  }
}

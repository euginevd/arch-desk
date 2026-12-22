/**
 * Makes a one-time link to add a passkey for the architect, run on the server:
 *
 *   docker compose --env-file .env -f deploy/container/compose.yml exec api node src/enrol.ts --email you@arcvault.com.au --name "Your Name"
 *   npm run enrol -- --email you@arcvault.com.au --name "Your Name"     (from apps/api, local)
 *
 * It adds the person as the architect if they aren't there, and prints a link that works once,
 * for 24 hours. Open it in the browser you'll sign in with and follow the prompt. Only someone
 * with a shell on the server can run this, which is what makes the first passkey safe to add.
 */
import { loadConfig } from "./config.ts";
import { migrate, postgres } from "./db.ts";
import { ENROL_HOURS, passkeyData } from "./passkeys.ts";

const arg = (name: string) => {
  const at = process.argv.indexOf(`--${name}`);
  return at >= 0 ? process.argv[at + 1]?.trim() : undefined;
};
const email = arg("email")?.toLowerCase();
const name = arg("name");
if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
  console.error('Give the architect\'s email: --email you@arcvault.com.au [--name "Your Name"]');
  process.exit(2);
}

const config = loadConfig(process.env);
const db = postgres(config.DATABASE_URL);
try {
  await migrate(db);
  const found = await db.query<{ id: string; architect: boolean; name: string }>(
    "SELECT id, architect, name FROM people WHERE email = $1",
    [email],
  );
  let person = found.rows[0];
  if (!person) {
    if (!name) {
      console.error(`No one has the email ${email} yet. Add --name "Their Name" to add them.`);
      process.exit(2);
    }
    const id = `p-${email.split("@")[0]?.replace(/[^a-z0-9]/g, "") ?? "architect"}`;
    const made = await db.query<{ id: string; architect: boolean; name: string }>(
      `INSERT INTO people (id, name, email, architect) VALUES ($1, $2, $3, true)
       RETURNING id, architect, name`,
      [id, name, email],
    );
    person = made.rows[0];
    await db.query("INSERT INTO audit_log (action, detail) VALUES ('person.add', $1::jsonb)", [
      JSON.stringify({ person: id, architect: true, via: "enrol command" }),
    ]);
  }
  if (!person?.architect) {
    console.error(`${email} isn't the architect, so the desk won't let them in.`);
    process.exit(2);
  }
  const { token } = await passkeyData(db).enrol(person.id, null);
  const origin = config.WEB_ORIGINS[0] ?? "http://localhost:5173";
  console.log(
    `\nA passkey link for ${person.name}, good once and for ${String(ENROL_HOURS)} hours:\n`,
  );
  console.log(`  ${origin}/desk#/enrol/${token}\n`);
} finally {
  await db.close();
}

import { readFileSync } from "node:fs";

// Secrets can come from files, so they aren't in a container's settings for anyone who can list
// them. SESSION_KEY_FILE names the file that has SESSION_KEY, and so on. The setup container makes
// the files (deploy/container/db/setup.sh).

/** PGPASSWORD is the database's password, which the database client reads by itself. */
const SECRETS = ["SESSION_KEY", "ENDPOINT_KEY", "DATA_KEY", "PGPASSWORD", "MAIL_PASSWORD"] as const;

/** Reads each file into its setting. A setting that has a value already is left as it is. */
export function readSecretFiles(env: Record<string, string | undefined> = process.env): void {
  for (const name of SECRETS) {
    const file = env[`${name}_FILE`];
    if (!file || env[name]) continue;
    const value = readFileSync(file, "utf8").trim();
    if (!value) throw new Error(`${name}_FILE: ${file} is empty`);
    env[name] = value;
  }
}

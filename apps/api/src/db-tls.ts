import { readFileSync } from "node:fs";
import { isIP } from "node:net";
import type { ConnectionOptions } from "node:tls";
import { z } from "zod";

// How the server and the engine talk to the database. "verify" uses TLS and checks the database's
// certificate, so nobody in between can read or change a design. "same-machine" sends it plain, and
// is only for a database beside the app: on this machine, or in the same set of containers.

export const TLS_ENV = {
  DATABASE_TLS: z
    .enum(["verify", "same-machine", ""])
    .optional()
    .transform((value) => value || undefined),
  /** The certificate that signed the database's, when it isn't a public one: a path to a PEM file. */
  DATABASE_CA: z
    .string()
    .optional()
    .transform((value) => value || undefined),
};

/** A name with no dots only means something inside one machine's own network. */
const besideUs = (host: string) =>
  host === "localhost" ||
  host === "[::1]" ||
  host === "::1" ||
  (isIP(host) === 4 && host.startsWith("127.")) ||
  /^[a-z0-9][a-z0-9_-]*$/i.test(host);

interface TlsEnv {
  DATABASE_URL: string;
  DATABASE_TLS?: "verify" | "same-machine" | undefined;
  DATABASE_CA?: string | undefined;
  ENVIRONMENT: "local" | "aws";
}

const modeOf = (env: TlsEnv) =>
  env.DATABASE_TLS ?? (env.ENVIRONMENT === "local" ? "same-machine" : "verify");

/** What's wrong with these settings, in words for whoever runs the app, or null. */
export function tlsProblem(env: TlsEnv): string | null {
  if (!URL.canParse(env.DATABASE_URL)) return "DATABASE_URL isn't an address";
  const url = new URL(env.DATABASE_URL);
  // The driver lets these win over what's set here, and some of them turn the check off.
  const own = [...url.searchParams.keys()].filter((name) =>
    /^(ssl|uselibpq|host|port)/i.test(name),
  );
  if (own.length) {
    return `Take ${own.join(", ")} out of DATABASE_URL. Set DATABASE_TLS and DATABASE_CA instead`;
  }
  if (modeOf(env) === "same-machine" && !besideUs(url.hostname)) {
    return "DATABASE_TLS=same-machine is only for a database on the same machine. Use verify";
  }
  return null;
}

/** The driver's TLS settings. False sends it plain. */
export function databaseTls(env: TlsEnv): ConnectionOptions | false {
  if (modeOf(env) === "same-machine") return false;
  return {
    rejectUnauthorized: true,
    minVersion: "TLSv1.2",
    ...(env.DATABASE_CA ? { ca: readFileSync(env.DATABASE_CA, "utf8") } : {}),
  };
}

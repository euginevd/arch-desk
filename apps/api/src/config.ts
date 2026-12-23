import { DEFAULT_MODEL, HOSTS_ENV } from "@arch-desk/engine";
import { z } from "zod";
import { DATA_KEY_ENV, dataKeyProblem } from "./data-key-env.ts";
import { TLS_ENV, tlsProblem } from "./db-tls.ts";

// Everything the API reads from its environment, checked once at start. A bad value stops the
// API before it serves anything, rather than failing on the first request.
const flag = z
  .enum(["true", "false", ""])
  .default("false")
  .transform((value) => value === "true");

// An empty value (as docker compose passes an unset variable) counts as not set.
const optional = z
  .string()
  .optional()
  .transform((value) => value || undefined);

const key = (name: string) =>
  z.string().min(32, `${name} must be at least 32 characters. Make one with: openssl rand -hex 32`);

const EnvSchema = z
  .object({
    ENVIRONMENT: z.enum(["local", "aws"]),
    PORT: z.coerce.number().int().positive().default(8100),
    DATABASE_URL: z.string().startsWith("postgres", "DATABASE_URL must be a postgres:// address"),
    ...TLS_ENV,
    ...DATA_KEY_ENV,
    // The whole install is a demo: anyone can sign in as a role, and everything in it is made up.
    // It turns on the two below. The server won't start if there's a real organisation too (demo.ts).
    DEMO: flag,
    // Adds the demo's organisation, people and designs if they aren't there. Alone, it's local only.
    SEED_DEMO: flag,
    // The demo's sign-in. Alone, it's local only: the API refuses to start with it anywhere else.
    LOCAL_SIGN_IN: flag,
    // Signs every session.
    SESSION_KEY: key("SESSION_KEY"),
    // Where the web app is served from. A state-changing request from anywhere else is refused.
    WEB_ORIGINS: z
      .string()
      .default("http://localhost:5173,http://127.0.0.1:5173")
      .transform((value) =>
        value
          .split(",")
          .map((origin) => origin.trim())
          .filter(Boolean),
      ),
    // The domain passkeys belong to. Defaults to the host of the first WEB_ORIGINS entry, which
    // is right when the web app and its passkeys live on the same host.
    PASSKEY_RP_ID: optional.pipe(
      z
        .string()
        .regex(/^[a-z0-9.-]+$/, "PASSKEY_RP_ID is a bare domain, like desk.arcvault.com.au")
        .optional(),
    ),
    // The model a queued review names. The engine records the one it ran on, and holds the key.
    REVIEW_MODEL: z.string().min(1).default(DEFAULT_MODEL),
    // Seals each test endpoint's token at rest. Without it, endpoints can't be added or tested.
    ENDPOINT_KEY: optional.pipe(
      z
        .string()
        .min(32, "ENDPOINT_KEY must be at least 32 characters. Make one with: openssl rand -hex 32")
        .optional(),
    ),
    // The ArcVault desk GitHub App, which reads a connected repository. Without it, repositories
    // can't be connected. The private key is the PEM GitHub gives, on one line with \n breaks.
    GITHUB_APP_ID: optional.pipe(z.string().regex(/^\d+$/, "GITHUB_APP_ID is a number").optional()),
    GITHUB_APP_PRIVATE_KEY: optional,
    GITHUB_APP_SLUG: z
      .string()
      .regex(/^[a-z0-9-]+$/)
      .default("arcvault-desk"),
    // Only for tests, or GitHub Enterprise.
    GITHUB_API_URL: optional.pipe(z.url().optional()),
    // Test endpoints on this organisation's own network, as host names with commas between them.
    // Any other endpoint has to be on a public address, over https (outbound.ts in the engine).
    ENDPOINT_PRIVATE_HOSTS: HOSTS_ENV,
    // How many proxies stand in front of the server, each adding who called it to X-Forwarded-For.
    // The web container is one. Set too high, a caller can pretend to be someone else.
    TRUSTED_PROXIES: optional
      .transform((value) => value ?? "1")
      .pipe(z.coerce.number<string>().int().min(0).max(5)),
    // Where uploaded designs are kept.
    FILES_DIR: z.string().min(1).default("data/files"),
    // Session cookies are Secure everywhere but plain-http localhost.
    COOKIE_SECURE: z
      .enum(["true", "false"])
      .default("true")
      .transform((value) => value === "true"),
  })
  .refine((env) => !env.LOCAL_SIGN_IN || env.DEMO || env.ENVIRONMENT === "local", {
    message: "LOCAL_SIGN_IN=true is only allowed when ENVIRONMENT=local, or in a DEMO",
    path: ["LOCAL_SIGN_IN"],
  })
  .refine((env) => !env.SEED_DEMO || env.DEMO || env.ENVIRONMENT === "local", {
    message: "SEED_DEMO=true is only allowed when ENVIRONMENT=local, or in a DEMO",
    path: ["SEED_DEMO"],
  })
  .refine((env) => !env.GITHUB_APP_ID === !env.GITHUB_APP_PRIVATE_KEY, {
    message: "Set GITHUB_APP_ID and GITHUB_APP_PRIVATE_KEY together, or neither",
    path: ["GITHUB_APP_PRIVATE_KEY"],
  })
  .refine((env) => env.ENDPOINT_KEY !== env.SESSION_KEY, {
    message: "ENDPOINT_KEY must differ from SESSION_KEY",
    path: ["ENDPOINT_KEY"],
  })
  .refine((env) => env.COOKIE_SECURE || env.ENVIRONMENT === "local", {
    message: "COOKIE_SECURE=false is only allowed when ENVIRONMENT=local",
    path: ["COOKIE_SECURE"],
  })
  .refine(
    (env) => env.ENVIRONMENT === "local" || (env.GITHUB_API_URL ?? "https:").startsWith("https:"),
    {
      message: "GITHUB_API_URL must start with https:// unless ENVIRONMENT=local",
      path: ["GITHUB_API_URL"],
    },
  )
  .refine((env) => env.ENVIRONMENT === "local" || env.WEB_ORIGINS.every(isHttps), {
    message: "Every WEB_ORIGINS entry must start with https:// unless ENVIRONMENT=local",
    path: ["WEB_ORIGINS"],
  })
  .superRefine((env, ctx) => {
    const tls = tlsProblem(env);
    if (tls) ctx.addIssue({ code: "custom", message: tls, path: ["DATABASE_TLS"] });
    const data = dataKeyProblem(env, [env.SESSION_KEY, env.ENDPOINT_KEY]);
    if (data) ctx.addIssue({ code: "custom", message: data, path: ["DATA_KEY"] });
  });

function isHttps(origin: string) {
  return origin.startsWith("https://");
}

export type Config = z.infer<typeof EnvSchema>;

export function loadConfig(env: Record<string, string | undefined>): Config {
  // An .env from before there was one app has a key for each side. The desk's becomes the one key.
  const SESSION_KEY = env.SESSION_KEY || env.SESSION_KEY_DESK;
  const demo = env.DEMO === "true" ? { LOCAL_SIGN_IN: "true", SEED_DEMO: "true" } : {};
  const parsed = EnvSchema.safeParse({ ...env, ...demo, SESSION_KEY });
  if (!parsed.success) {
    const problems = parsed.error.issues.map(
      (issue) => `${issue.path.join(".")}: ${issue.message}`,
    );
    throw new Error(`The API's settings are wrong:\n- ${problems.join("\n- ")}`);
  }
  return parsed.data;
}

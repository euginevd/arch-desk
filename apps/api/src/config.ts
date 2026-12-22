import { DEFAULT_BUDGETS } from "@arch-desk/assurance";
import { DEFAULT_MODEL } from "@arch-desk/engine";
import { z } from "zod";

// Everything the API reads from its environment, checked once at start. A bad value stops the
// API before it serves anything, rather than failing on the first request.
const flag = z
  .enum(["true", "false"])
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
    // Adds the demo organisations and people if they aren't there. Local only.
    SEED_DEMO: flag,
    // The demo accounts. Local only: the API refuses to start with them anywhere else.
    LOCAL_SIGN_IN: flag,
    // One key per audience, so a customer's session can never be read as the architect's.
    SESSION_KEY_APP: key("SESSION_KEY_APP"),
    SESSION_KEY_DESK: key("SESSION_KEY_DESK"),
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
    // The reviewer's model. Without a key the desk can't start a review, and says so.
    ANTHROPIC_API_KEY: optional,
    // Only when the key is scoped to a workspace.
    ANTHROPIC_WORKSPACE_ID: optional,
    REVIEW_MODEL: z.string().min(1).default(DEFAULT_MODEL),
    // Input plus output tokens one review may use before it is stopped.
    REVIEW_MAX_TOKENS: z.coerce.number().int().positive().default(DEFAULT_BUDGETS.maxTokens),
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
    // Session cookies are Secure everywhere but plain-http localhost.
    COOKIE_SECURE: z
      .enum(["true", "false"])
      .default("true")
      .transform((value) => value === "true"),
  })
  .refine((env) => !env.LOCAL_SIGN_IN || env.ENVIRONMENT === "local", {
    message: "LOCAL_SIGN_IN=true is only allowed when ENVIRONMENT=local",
    path: ["LOCAL_SIGN_IN"],
  })
  .refine((env) => !env.SEED_DEMO || env.ENVIRONMENT === "local", {
    message: "SEED_DEMO=true is only allowed when ENVIRONMENT=local",
    path: ["SEED_DEMO"],
  })
  .refine((env) => !env.GITHUB_APP_ID === !env.GITHUB_APP_PRIVATE_KEY, {
    message: "Set GITHUB_APP_ID and GITHUB_APP_PRIVATE_KEY together, or neither",
    path: ["GITHUB_APP_PRIVATE_KEY"],
  })
  .refine(
    (env) =>
      env.ENDPOINT_KEY === undefined ||
      (env.ENDPOINT_KEY !== env.SESSION_KEY_APP && env.ENDPOINT_KEY !== env.SESSION_KEY_DESK),
    {
      message: "ENDPOINT_KEY must differ from the session keys",
      path: ["ENDPOINT_KEY"],
    },
  )
  .refine((env) => env.SESSION_KEY_APP !== env.SESSION_KEY_DESK, {
    message: "SESSION_KEY_APP and SESSION_KEY_DESK must be different",
    path: ["SESSION_KEY_DESK"],
  })
  .refine((env) => env.COOKIE_SECURE || env.ENVIRONMENT === "local", {
    message: "COOKIE_SECURE=false is only allowed when ENVIRONMENT=local",
    path: ["COOKIE_SECURE"],
  });

export type Config = z.infer<typeof EnvSchema>;

export function loadConfig(env: Record<string, string | undefined>): Config {
  const parsed = EnvSchema.safeParse(env);
  if (!parsed.success) {
    const problems = parsed.error.issues.map(
      (issue) => `${issue.path.join(".")}: ${issue.message}`,
    );
    throw new Error(`The API's settings are wrong:\n- ${problems.join("\n- ")}`);
  }
  return parsed.data;
}

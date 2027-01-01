import { DATA_KEY_ENV, dataKeyProblem } from "@arch-desk/api/data-key-env";
import { TLS_ENV, tlsProblem } from "@arch-desk/api/db-tls";
import { DEFAULT_BUDGETS } from "@arch-desk/assurance";
import { REVIEW_LIMITS } from "@arch-desk/api/design-runner";
import { DEFAULT_MODEL, HOSTS_ENV } from "@arch-desk/engine";
import { z } from "zod";

// Everything the engine reads from its environment, checked once at start. It has no session keys
// and no web origins: nobody signs in here, and it serves nothing.

// An empty value (as docker compose passes an unset variable) counts as not set.
const optional = z
  .string()
  .optional()
  .transform((value) => value || undefined);

const EnvSchema = z
  .object({
    // The same as the server's.
    ENVIRONMENT: z.enum(["local", "aws"]),
    DATABASE_URL: z.string().startsWith("postgres", "DATABASE_URL must be a postgres:// address"),
    ...TLS_ENV,
    ...DATA_KEY_ENV,
    // The reviewer's model. Without a key reviews wait in the queue, and the desk says why.
    ANTHROPIC_API_KEY: optional,
    // The demo's practice answers: simple rules in code answer instead of a model, so nothing is
    // spent and nothing leaves. It's used even when there's a key.
    DEMO: z
      .string()
      .optional()
      .transform((value) => value === "true"),
    PRACTICE_ANSWERS: z
      .string()
      .optional()
      .transform((value) => value === "true"),
    // With PRACTICE_ANSWERS on, a model still writes for the people who submit designs: a short note
    // becomes a paragraph, and a request is talked through. Only the design writer and the request
    // helper get it. The reviewers stay on rules in code.
    WRITING_HELP: z
      .string()
      .optional()
      .transform((value) => value === "true"),
    // Someone's own Claude plan, for a demo: for writing help, and for everything once its switch is
    // on in Platform, Features.
    CLAUDE_CODE_OAUTH_TOKEN: optional,
    // Only when the key is scoped to a workspace.
    ANTHROPIC_WORKSPACE_ID: optional,
    REVIEW_MODEL: z.string().min(1).default(DEFAULT_MODEL),
    // The most one design's review may use before it stops and says why: input plus output tokens
    // for all five AI reviewers, and minutes.
    DESIGN_REVIEW_MAX_TOKENS: z.coerce.number().int().positive().default(REVIEW_LIMITS.tokens),
    DESIGN_REVIEW_MAX_MINUTES: z.coerce
      .number()
      .int()
      .min(1)
      .max(1440)
      .default(REVIEW_LIMITS.minutes),
    // The same tokens for a phase of a go-live review.
    REVIEW_MAX_TOKENS: z.coerce.number().int().positive().default(DEFAULT_BUDGETS.maxTokens),
    // Uploaded designs, which it only reads. The same folder as the server's.
    FILES_DIR: z.string().min(1).default("data/files"),
    // Where Software Factory keeps the apps it builds. Empty: a folder beside the designs.
    FACTORY_DIR: optional,
    // Reviews at once.
    WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(100).default(10),
    // How long running work gets to finish when the container stops. After that it's handed to
    // another worker. Keep it under the time Docker waits before it kills the container.
    WORKER_GRACE_SECONDS: z.coerce.number().int().min(0).default(50),
    // Opens each test endpoint's token. The same key the server seals them with.
    ENDPOINT_KEY: optional.pipe(
      z.string().min(32, "ENDPOINT_KEY must be at least 32 characters").optional(),
    ),
    // Only for tests: a stand-in for GitHub.
    GITHUB_API_URL: optional.pipe(z.url().optional()),
    // Test endpoints on this organisation's own network. The same list as the server's.
    ENDPOINT_PRIVATE_HOSTS: HOSTS_ENV,
  })
  .refine((env) => !env.PRACTICE_ANSWERS || env.DEMO, {
    message: "PRACTICE_ANSWERS=true is only allowed in a DEMO: nobody should sign on them",
    path: ["PRACTICE_ANSWERS"],
  })
  .refine((env) => !env.WRITING_HELP || env.ANTHROPIC_API_KEY || env.CLAUDE_CODE_OAUTH_TOKEN, {
    message: "WRITING_HELP=true needs CLAUDE_CODE_OAUTH_TOKEN or ANTHROPIC_API_KEY",
    path: ["WRITING_HELP"],
  })
  .refine(
    (env) => env.ENVIRONMENT === "local" || (env.GITHUB_API_URL ?? "https:").startsWith("https:"),
    {
      message: "GITHUB_API_URL must start with https:// unless ENVIRONMENT=local",
      path: ["GITHUB_API_URL"],
    },
  )
  .superRefine((env, ctx) => {
    const tls = tlsProblem(env);
    if (tls) ctx.addIssue({ code: "custom", message: tls, path: ["DATABASE_TLS"] });
    const data = dataKeyProblem(env, [env.ENDPOINT_KEY]);
    if (data) ctx.addIssue({ code: "custom", message: data, path: ["DATA_KEY"] });
  });

export type WorkerConfig = z.infer<typeof EnvSchema>;

export function loadConfig(env: Record<string, string | undefined>): WorkerConfig {
  const parsed = EnvSchema.safeParse(env);
  if (!parsed.success) {
    const problems = parsed.error.issues.map(
      (issue) => `${issue.path.join(".")}: ${issue.message}`,
    );
    throw new Error(`The engine's settings are wrong:\n- ${problems.join("\n- ")}`);
  }
  return parsed.data;
}

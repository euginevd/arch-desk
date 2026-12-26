import { DEFAULT_MODEL, HOSTS_ENV } from "@arch-desk/engine";
import { z } from "zod";
import { DATA_KEY_ENV, dataKeyProblem } from "./data-key-env.ts";
import { TLS_ENV, tlsProblem } from "./db-tls.ts";
import { type Feature, FEATURES, isFeature } from "./features.ts";

// Everything the API reads from its environment, checked once at start. A bad value stops the
// API before it serves anything, rather than failing on the first request.
const flag = z
  .enum(["true", "false", ""])
  .default("false")
  .transform((value) => value === "true");

const featureIds = z
  .string()
  .default("")
  .transform((value, ctx): Feature[] =>
    value
      .split(",")
      .map((id) => id.trim())
      .filter(Boolean)
      .flatMap((id) => {
        if (isFeature(id)) return [id];
        ctx.addIssue(`${id} isn't a feature. They are: ${FEATURES.join(", ")}.`);
        return [];
      }),
  );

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
    // The routes, the server's health and its metrics. Only our own machines reach this one.
    PORT: z.coerce.number().int().positive().default(8100),
    // The pages people see, and where they're served. Without the folder, something else serves them
    // (npm run dev).
    PAGES_DIR: optional,
    PAGES_PORT: z.coerce.number().int().positive().default(8080),
    DATABASE_URL: z.string().startsWith("postgres", "DATABASE_URL must be a postgres:// address"),
    ...TLS_ENV,
    ...DATA_KEY_ENV,
    // The whole install is a demo: anyone can sign in as a role. It turns on LOCAL_SIGN_IN, and
    // starts with seven people and no designs. The server won't start if there's a real organisation too (demo.ts).
    DEMO: flag,
    // The worker answers with simple rules in code instead of a model. Here it's only shown.
    PRACTICE_ANSWERS: flag,
    // With the one above on, a model still writes for the people who submit designs. Reviews don't
    // use it. Here it's only shown: the worker has the key.
    WRITING_HELP: flag,
    // The engine has a token for someone's own Claude plan, for test runs in a demo. The token itself
    // never comes here.
    PLAN_READY: flag,
    // Features fixed on or off for the whole install, by id and split by commas (features.ts). Nobody
    // can change those in the app.
    FEATURES_ON: featureIds,
    FEATURES_OFF: featureIds,
    // Platform, Features, where an admin switches the rest. "false" takes the page and its routes away.
    FEATURES_PAGE: z
      .enum(["true", "false", ""])
      .default("true")
      .transform((value) => value !== "false"),
    // For the automated checks only: adds made-up designs at every stage. Never on a database people use.
    SEED_DEMO: flag,
    // The company the demo is for: the name beside each person's.
    DEMO_COMPANY: z.string().trim().min(1).max(80).default("Financial Group"),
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
    // Single sign-on with the organisation's own provider (docs/single-sign-on.md). For Microsoft
    // Entra ID, the tenant is enough. Another provider gives its issuer address instead.
    SSO_TENANT_ID: optional.pipe(
      z
        .guid(
          "SSO_TENANT_ID is the Directory (tenant) ID, like 00000000-0000-0000-0000-000000000000",
        )
        .toLowerCase()
        .optional(),
    ),
    SSO_ISSUER: optional.pipe(z.url("SSO_ISSUER is an address, starting with https://").optional()),
    SSO_CLIENT_ID: optional,
    // One of these: a secret, or a certificate with its private key (PEM, on one line with \n breaks).
    SSO_CLIENT_SECRET: optional,
    SSO_CLIENT_CERT: optional,
    SSO_CLIENT_KEY: optional,
    // The Conditional Access authentication context Entra has to meet before someone with a work login
    // signs anything, such as c1. Its number is the organisation's own. Empty: a recent sign-in.
    SSO_SIGN_CONTEXT: optional.pipe(
      z
        .string()
        .toLowerCase()
        .regex(/^c[1-9]\d?$/, "SSO_SIGN_CONTEXT is an authentication context's ID, from c1 to c99")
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
    // Only for tests: a stand-in for GitHub.
    GITHUB_API_URL: optional.pipe(z.url().optional()),
    // Lets the organisation's own monitoring read /metrics, as a bearer token. Without it there are
    // no metrics to read.
    METRICS_TOKEN: optional.pipe(key("METRICS_TOKEN").optional()),
    // Test endpoints on this organisation's own network, as host names with commas between them.
    // Any other endpoint has to be on a public address, over https (outbound.ts in the engine).
    ENDPOINT_PRIVATE_HOSTS: HOSTS_ENV,
    // How many proxies stand in front of the server, each adding who called it to X-Forwarded-For.
    // None in Docker on one computer, and a cloud's load balancer is one. Set too high, a caller can
    // pretend to be someone else.
    TRUSTED_PROXIES: optional
      .transform((value) => value ?? "0")
      .pipe(z.coerce.number<string>().int().min(0).max(5)),
    // The mail server that sends email about designs (docs/email.md). Empty: no email is sent.
    MAIL_HOST: optional.pipe(
      z
        .string()
        .regex(/^[A-Za-z0-9.:-]+$/, "MAIL_HOST is a host name, like smtp.example.com")
        .optional(),
    ),
    // 465 uses TLS from the start. Any other switches to it, and sends nothing if it can't.
    MAIL_PORT: optional
      .transform((value) => value ?? "465")
      .pipe(z.coerce.number<string>().int().min(1).max(65535)),
    MAIL_USER: optional,
    MAIL_PASSWORD: optional,
    // The address emails come from.
    MAIL_FROM: optional.pipe(z.email("MAIL_FROM is an email address").optional()),
    // Sends every email here, and none to anyone else. A demo only sends with this set.
    MAIL_ONLY_TO: optional.pipe(z.email("MAIL_ONLY_TO is an email address").optional()),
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
  .refine((env) => !env.SEED_DEMO || (!env.DEMO && env.ENVIRONMENT === "local"), {
    message: "SEED_DEMO=true is only for automated checks: ENVIRONMENT=local, with DEMO off",
    path: ["SEED_DEMO"],
  })
  .refine((env) => !env.FEATURES_ON.some((each) => env.FEATURES_OFF.includes(each)), {
    message: "A feature can't be in both FEATURES_ON and FEATURES_OFF",
    path: ["FEATURES_OFF"],
  })
  .refine((env) => !env.FEATURES_ON.includes("tests-on-plan") || (env.DEMO && env.PLAN_READY), {
    message: "tests-on-plan is only for a demo, with CLAUDE_CODE_OAUTH_TOKEN set",
    path: ["FEATURES_ON"],
  })
  .superRefine((env, wrong) => {
    const problem = singleSignOnProblem(env);
    if (problem) wrong.addIssue({ code: "custom", ...problem });
  })
  .refine((env) => !env.MAIL_HOST === !env.MAIL_FROM, {
    message: "set MAIL_HOST and MAIL_FROM together",
    path: ["MAIL_FROM"],
  })
  .refine((env) => !env.MAIL_USER === !env.MAIL_PASSWORD, {
    message: "set MAIL_USER and MAIL_PASSWORD together",
    path: ["MAIL_PASSWORD"],
  })
  .refine((env) => env.ENDPOINT_KEY !== env.SESSION_KEY, {
    message: "ENDPOINT_KEY must differ from SESSION_KEY",
    path: ["ENDPOINT_KEY"],
  })
  .refine(
    (env) => !env.METRICS_TOKEN || ![env.SESSION_KEY, env.ENDPOINT_KEY].includes(env.METRICS_TOKEN),
    {
      message: "METRICS_TOKEN must differ from SESSION_KEY and ENDPOINT_KEY",
      path: ["METRICS_TOKEN"],
    },
  )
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

interface SingleSignOn {
  ENVIRONMENT: string;
  LOCAL_SIGN_IN: boolean;
  SSO_TENANT_ID?: string | undefined;
  SSO_ISSUER?: string | undefined;
  SSO_CLIENT_ID?: string | undefined;
  SSO_CLIENT_SECRET?: string | undefined;
  SSO_CLIENT_CERT?: string | undefined;
  SSO_CLIENT_KEY?: string | undefined;
  SSO_SIGN_CONTEXT?: string | undefined;
}

/** Single sign-on is set up in full, or not at all. Half of it would only fail at a sign-in. */
function singleSignOnProblem(env: SingleSignOn): { path: string[]; message: string } | null {
  const {
    SSO_TENANT_ID: tenant,
    SSO_ISSUER: issuer,
    SSO_CLIENT_ID: client,
    SSO_CLIENT_SECRET: secret,
    SSO_CLIENT_CERT: cert,
    SSO_CLIENT_KEY: key,
    SSO_SIGN_CONTEXT: context,
  } = env;
  if (![tenant, issuer, client, secret, cert, key, context].some(Boolean)) return null;
  const at = (path: string, message: string) => ({ path: [path], message });
  if (env.LOCAL_SIGN_IN) {
    return at("SSO_CLIENT_ID", "the demo has no single sign-on. Turn off DEMO, or empty SSO_*");
  }
  if (!client) return at("SSO_CLIENT_ID", "single sign-on needs the app's client ID too");
  if (!tenant && !issuer) {
    return at("SSO_TENANT_ID", "single sign-on needs the tenant ID, or SSO_ISSUER");
  }
  if (context && !tenant) {
    return at("SSO_SIGN_CONTEXT", "is only for Microsoft Entra ID, so it needs SSO_TENANT_ID");
  }
  if (!cert !== !key)
    return at("SSO_CLIENT_KEY", "set SSO_CLIENT_CERT and SSO_CLIENT_KEY together");
  if (!secret === !cert) {
    return at("SSO_CLIENT_SECRET", "set a client secret or a certificate, and not both");
  }
  if (issuer && !issuer.startsWith("https://")) {
    const here = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/.test(issuer);
    if (!here || env.ENVIRONMENT !== "local") {
      return at("SSO_ISSUER", "must be https, except on this machine when ENVIRONMENT=local");
    }
  }
  return null;
}

function isHttps(origin: string) {
  return origin.startsWith("https://");
}

export type Config = z.infer<typeof EnvSchema>;

/** Whether a model writes in a draft: always with one, and only when it's asked for without. */
export const writesWithModel = (config: Config): boolean =>
  !(config.DEMO && config.PRACTICE_ANSWERS) || config.WRITING_HELP;

export function loadConfig(env: Record<string, string | undefined>): Config {
  // An .env from before there was one app has a key for each side. The desk's becomes the one key.
  const SESSION_KEY = env.SESSION_KEY || env.SESSION_KEY_DESK;
  const demo = env.DEMO === "true" ? { LOCAL_SIGN_IN: "true" } : {};
  const parsed = EnvSchema.safeParse({ ...env, ...demo, SESSION_KEY });
  if (!parsed.success) {
    const problems = parsed.error.issues.map(
      (issue) => `${issue.path.join(".")}: ${issue.message}`,
    );
    throw new Error(`The API's settings are wrong:\n- ${problems.join("\n- ")}`);
  }
  return parsed.data;
}

/** Anyone can sign in as one of the made-up people here, or the automated checks' data is loaded. */
export const demoOn = (config: Pick<Config, "LOCAL_SIGN_IN" | "SEED_DEMO">): boolean =>
  config.LOCAL_SIGN_IN || config.SEED_DEMO;

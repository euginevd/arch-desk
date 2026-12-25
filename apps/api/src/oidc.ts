import { createHash, createPrivateKey, randomUUID, X509Certificate } from "node:crypto";
import { createRemoteJWKSet, errors, jwtVerify, SignJWT } from "jose";
import { z } from "zod";
import type { Config } from "./config.ts";

// The organisation's sign-in provider, over standard OpenID Connect: an authorisation code with
// PKCE, then an ID token that's checked in full. It's set up for one Microsoft Entra tenant, or for
// another provider by its address (docs/single-sign-on.md). Nothing here is stored or logged: not
// the code, not a token, not the secret.

/** How far the provider's clock and ours may be apart. */
export const CLOCK_SKEW_SECONDS = 60;
const TIMEOUT_MS = 8_000;
const SETTINGS_FOR_MS = 60 * 60 * 1000;

export type ProviderFault =
  /** It didn't answer, or it says it's having trouble. */
  | "provider-down"
  /** It answered, and our settings are wrong. */
  | "setup"
  /** What came back didn't pass the checks. */
  | "not-accepted";
export class ProviderProblem extends Error {
  readonly why: ProviderFault;
  constructor(why: ProviderFault, message: string) {
    super(message);
    this.why = why;
  }
}

/** Who the provider says this is. Only `tenant` and `subject` identify them. */
export interface WorkIdentity {
  tenant: string;
  subject: string;
  name: string;
  email: string;
  username: string | null;
  /** The values in the token's roles claim, not yet checked against ours. */
  roles: string[];
  /** When they last proved who they are (Unix seconds), or null when the token doesn't say. */
  authTime: number | null;
  /** Whether they used more than one factor, or null when the token doesn't say how they signed in. */
  multiFactor: boolean | null;
  /** The authentication contexts the token says they met, such as c1. */
  contexts: string[];
}

export interface Provider {
  signInUrl(ask: {
    state: string;
    nonce: string;
    verifier: string;
    /** Makes them prove who they are now, even if they're already signed in there. */
    again?:
      | {
          username: string | null;
          /** The authentication context to meet, when the settings name one. */
          context?: string | undefined;
        }
      | undefined;
    /** Lets them pick another account, when the one they're signed in with there didn't work. */
    choose?: boolean | undefined;
  }): Promise<string>;
  /** Swaps the code for an ID token, and checks it. */
  redeem(answer: { code: string; nonce: string; verifier: string }): Promise<WorkIdentity>;
  /** The provider's own name for itself. A callback that names another one is refused. */
  issuer: string;
}

const ProviderSettings = z.object({
  issuer: z.string(),
  authorization_endpoint: z.url(),
  token_endpoint: z.url(),
  jwks_uri: z.url(),
  // Left out, the standard says "basic".
  token_endpoint_auth_methods_supported: z.array(z.string()).default(["client_secret_basic"]),
});
type ProviderSettings = z.infer<typeof ProviderSettings>;

const Claims = z.object({
  sub: z.string().min(1).max(255),
  nonce: z.string(),
  azp: z.string().optional(),
  tid: z.string().optional(),
  oid: z.string().min(1).max(255).optional(),
  name: z.string().optional(),
  email: z.string().optional(),
  preferred_username: z.string().optional(),
  roles: z.array(z.string()).optional(),
  auth_time: z.number().int().positive().optional(),
  // How they signed in (RFC 8176), and the contexts they met. Entra documents a list for both.
  amr: z.array(z.string()).optional(),
  acrs: z.union([z.array(z.string()), z.string().transform((one) => [one])]).optional(),
});

const PEM_BREAK = /\\n/g;

/** The certificate Entra checks instead of a secret, as the parts a signed request needs. */
function certificateFrom(cert: string, key: string) {
  try {
    const certificate = new X509Certificate(cert.replace(PEM_BREAK, "\n"));
    const privateKey = createPrivateKey(key.replace(PEM_BREAK, "\n"));
    if (!certificate.checkPrivateKey(privateKey)) throw new Error("not a pair");
    const thumbprint = createHash("sha256").update(certificate.raw).digest("base64url");
    return { privateKey, thumbprint };
  } catch {
    // The reason could quote the key, so it's left out.
    throw new Error(
      "SSO_CLIENT_CERT and SSO_CLIENT_KEY must be a certificate and its own private key, as PEM",
    );
  }
}

/** The provider from the settings, or null when single sign-on isn't set up. */
export function providerFrom(config: Config): Provider | null {
  const { SSO_CLIENT_ID: clientId, SSO_TENANT_ID: tenantId, SSO_CLIENT_SECRET: secret } = config;
  const issuer =
    config.SSO_ISSUER ?? (tenantId && `https://login.microsoftonline.com/${tenantId}/v2.0`);
  if (!clientId || !issuer) return null;
  const certificate =
    config.SSO_CLIENT_CERT && config.SSO_CLIENT_KEY
      ? certificateFrom(config.SSO_CLIENT_CERT, config.SSO_CLIENT_KEY)
      : null;
  const redirectUrl = `${config.WEB_ORIGINS[0] ?? "http://localhost:5173"}/api/work/sso/callback`;

  /** Plain http only when the provider's own address is, which the settings allow on this machine. */
  const safe = (address: string) =>
    new URL(address).protocol === "https:" || issuer.startsWith("http://");

  let known: { settings: ProviderSettings; keys: ReturnType<typeof keySet>; until: number } | null =
    null;
  // Refetched when a token names a key it doesn't have, so a new key works without a restart.
  const keySet = (address: string) =>
    createRemoteJWKSet(new URL(address), { timeoutDuration: TIMEOUT_MS });

  async function readSettings() {
    if (known && Date.now() < known.until) return known;
    let body: unknown;
    try {
      const response = await fetch(
        `${issuer?.replace(/\/$/, "") ?? ""}/.well-known/openid-configuration`,
        { redirect: "error", signal: AbortSignal.timeout(TIMEOUT_MS) },
      );
      if (!response.ok) throw new Error(`status ${String(response.status)}`);
      body = await response.json();
    } catch (error) {
      // What it said before still works: addresses rarely change.
      if (known) return known;
      throw new ProviderProblem("provider-down", `Its settings didn't load: ${reason(error)}`);
    }
    const parsed = ProviderSettings.safeParse(body);
    if (!parsed.success) throw new ProviderProblem("setup", "Its settings aren't OpenID Connect.");
    const settings = parsed.data;
    if (settings.issuer !== issuer) {
      throw new ProviderProblem("setup", "It names a different issuer from the one in .env.");
    }
    const { authorization_endpoint: signIn, token_endpoint: token, jwks_uri: jwks } = settings;
    if (![signIn, token, jwks].every(safe)) {
      throw new ProviderProblem("setup", "One of its addresses isn't https.");
    }
    known = {
      settings,
      keys: known?.settings.jwks_uri === jwks ? known.keys : keySet(jwks),
      until: Date.now() + SETTINGS_FOR_MS,
    };
    return known;
  }

  /** How we prove to the provider that it's us. */
  async function proof(settings: ProviderSettings, form: URLSearchParams, headers: Headers) {
    if (certificate) {
      const assertion = await new SignJWT({})
        .setProtectedHeader({ alg: "PS256", typ: "JWT", "x5t#S256": certificate.thumbprint })
        .setIssuer(clientId ?? "")
        .setSubject(clientId ?? "")
        .setAudience(settings.token_endpoint)
        .setJti(randomUUID())
        .setIssuedAt()
        .setNotBefore("0s")
        .setExpirationTime("5m")
        .sign(certificate.privateKey);
      form.set("client_assertion_type", "urn:ietf:params:oauth:client-assertion-type:jwt-bearer");
      form.set("client_assertion", assertion);
    } else if (settings.token_endpoint_auth_methods_supported.includes("client_secret_post")) {
      form.set("client_secret", secret ?? "");
    } else {
      // Each half is form-encoded first (RFC 6749, 2.3.1).
      const encoded = (text: string) => new URLSearchParams({ v: text }).toString().slice(2);
      const pair = `${encoded(clientId ?? "")}:${encoded(secret ?? "")}`;
      headers.set("Authorization", `Basic ${Buffer.from(pair).toString("base64")}`);
    }
  }

  async function idTokenFor(settings: ProviderSettings, code: string, verifier: string) {
    const form = new URLSearchParams({
      grant_type: "authorization_code",
      client_id: clientId ?? "",
      code,
      redirect_uri: redirectUrl,
      code_verifier: verifier,
    });
    const headers = new Headers({ Accept: "application/json" });
    await proof(settings, form, headers);
    let status: number;
    let body: unknown;
    try {
      const response = await fetch(settings.token_endpoint, {
        method: "POST",
        headers,
        body: form,
        redirect: "error",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      status = response.status;
      body = await response.json().catch(() => null);
    } catch (error) {
      throw new ProviderProblem("provider-down", `The code wasn't swapped: ${reason(error)}`);
    }
    if (status >= 500 || status === 429) {
      throw new ProviderProblem("provider-down", `The code wasn't swapped: ${String(status)}`);
    }
    const { data } = z
      .object({
        id_token: z.string().optional(),
        error: z.string().optional(),
        error_description: z.string().optional(),
      })
      .safeParse(body);
    if (data?.id_token) return data.id_token;
    // Entra's own code for the problem is the one an administrator can look up. The rest of what it
    // says can name people, so it stays out of the log.
    const code_ = /^[a-z_]{1,40}$/.exec(data?.error ?? "")?.[0] ?? "no ID token";
    const entra = /AADSTS\d{4,9}/.exec(data?.error_description ?? "")?.[0];
    throw new ProviderProblem(
      data?.error === "invalid_grant" ? "not-accepted" : "setup",
      `The code wasn't swapped: ${[code_, entra].filter(Boolean).join(", ")}`,
    );
  }

  return {
    issuer,

    async signInUrl({ state, nonce, verifier, again, choose }) {
      const { settings } = await readSettings();
      const url = new URL(settings.authorization_endpoint);
      const ask: Record<string, string> = {
        client_id: clientId,
        response_type: "code",
        // The answer comes back as a link. A form posted from another site would need a cookie that
        // any site can make the browser send.
        response_mode: "query",
        redirect_uri: redirectUrl,
        scope: "openid profile email",
        state,
        nonce,
        code_challenge: createHash("sha256").update(verifier).digest("base64url"),
        code_challenge_method: "S256",
        // max_age is the standard's way to ask, and Entra documents prompt=login. The time in the
        // token is what counts.
        ...(again ? { prompt: "login", max_age: "0" } : choose ? { prompt: "select_account" } : {}),
        ...(again?.username ? { login_hint: again.username } : {}),
        // Asked for in the ID token, because that's the one arch-desk reads.
        ...(again?.context
          ? {
              claims: JSON.stringify({
                id_token: { acrs: { essential: true, value: again.context } },
              }),
            }
          : {}),
      };
      for (const [name, value] of Object.entries(ask)) url.searchParams.set(name, value);
      return url.href;
    },

    async redeem({ code, nonce, verifier }) {
      const { settings, keys } = await readSettings();
      const token = await idTokenFor(settings, code, verifier);
      let claims: z.infer<typeof Claims>;
      try {
        const { payload } = await jwtVerify(token, keys, {
          // What Entra signs with, and what every OpenID Connect provider has to offer.
          algorithms: ["RS256"],
          issuer,
          audience: clientId,
          clockTolerance: CLOCK_SKEW_SECONDS,
          requiredClaims: ["exp", "iat", "sub", "nonce"],
        });
        claims = Claims.parse(payload);
        if (Array.isArray(payload.aud) && payload.aud.length > 1 && claims.azp !== clientId) {
          throw new ProviderProblem("not-accepted", "The token was made for another app too.");
        }
      } catch (error) {
        throw tokenProblem(error);
      }
      if (claims.nonce !== nonce) {
        throw new ProviderProblem("not-accepted", "The token answers a different request.");
      }
      if (tenantId && claims.tid?.toLowerCase() !== tenantId) {
        throw new ProviderProblem("not-accepted", "The token is from another tenant.");
      }
      const subject = tenantId ? claims.oid : claims.sub;
      const email = (claims.email ?? claims.preferred_username ?? "").trim().toLowerCase();
      if (!subject || !email) {
        throw new ProviderProblem("setup", `The token has no ${subject ? "email" : "oid"} claim.`);
      }
      return {
        tenant: tenantId ?? issuer,
        subject,
        name: (claims.name?.trim() || email).slice(0, 100),
        email: email.slice(0, 200),
        username: claims.preferred_username?.slice(0, 200) ?? null,
        roles: claims.roles ?? [],
        authTime: claims.auth_time ?? null,
        multiFactor: claims.amr ? claims.amr.includes("mfa") : null,
        contexts: claims.acrs ?? [],
      };
    },
  };
}

const reason = (error: unknown) =>
  error instanceof Error ? (error.cause instanceof Error ? error.cause : error).message : "unknown";

/** Whether the token was wrong, or its keys couldn't be read. */
function tokenProblem(error: unknown): ProviderProblem {
  if (error instanceof ProviderProblem) return error;
  const wrong =
    error instanceof z.ZodError ||
    (error instanceof errors.JOSEError &&
      !(error instanceof errors.JWKSTimeout) &&
      // The library's plain error is for an answer from the key address that isn't keys.
      error.code !== "ERR_JOSE_GENERIC");
  const what = error instanceof errors.JOSEError ? error.code : "its claims aren't the right shape";
  return wrong
    ? new ProviderProblem("not-accepted", `The token didn't pass: ${what}`)
    : new ProviderProblem("provider-down", `Its keys didn't load: ${reason(error)}`);
}

import {
  createHash,
  generateKeyPairSync,
  type KeyObject,
  randomBytes,
  X509Certificate,
} from "node:crypto";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { exportJWK, type JWTPayload, jwtVerify, SignJWT } from "jose";

/** Someone who works at the made-up organisation, as its directory knows them. */
export interface Account {
  oid: string;
  name: string;
  username: string;
  roles?: string[];
}

/** Changes what the next answers say, to try what a broken or hostile provider would send. */
export interface Twist {
  claims?: Record<string, unknown>;
  /** Signs with a key it doesn't publish, under a published key's name. */
  wrongKey?: boolean;
  /** Signs with the client secret instead of its own key. */
  hs256?: boolean;
  /** No signature at all. */
  unsigned?: boolean;
  /** The token address answers with this instead. */
  tokenAnswer?: { status: number; body: unknown };
  keysDown?: boolean;
}

export const STAND_IN = {
  tenant: "11111111-2222-3333-4444-555555555555",
  clientId: "66666666-7777-8888-9999-000000000000",
  secret: "a stand-in secret & nothing real",
} as const;

/** The authentication context the app asked for in the ID token, as met. */
const contextOf = (ask: URLSearchParams) => {
  const claims = JSON.parse(ask.get("claims") ?? "{}") as {
    id_token?: { acrs?: { value?: string } };
  };
  const value = claims.id_token?.acrs?.value;
  return value ? { acrs: [value] } : {};
};

const html = (text: string) => text.replace(/[&<>"]/g, (c) => `&#${String(c.charCodeAt(0))};`);

/**
 * A stand-in for Microsoft Entra ID: a real server with its own keys, shaped like Microsoft's
 * documents say theirs is. It checks what a provider checks: the redirect address, the secret or the
 * certificate, PKCE, and that a code is used once. It remembers who's signed in with a cookie, and
 * asks again when it's told to. It isn't Entra: it only shows arch-desk keeps to the standard.
 */
export async function fakeProvider(options: {
  redirectUri: string;
  accounts: Account[];
  /** PEM. When set, the app has to prove itself with this certificate and not the secret. */
  certificate?: string;
  /** Leaves out auth_time, as Entra does until an administrator adds the claim. */
  noAuthTime?: boolean;
  /** Offers only the standard's "basic" way to send the secret. */
  basic?: boolean;
  port?: number;
}) {
  const newKey = () => {
    const pair = generateKeyPairSync("rsa", { modulusLength: 2048 });
    return { ...pair, kid: randomBytes(6).toString("hex") };
  };
  let key = newKey();
  let twist: Twist = {};
  const codes = new Map<string, { account: Account; authTime: number; ask: URLSearchParams }>();
  /** Every request for a sign-in, as the browser brought it. */
  const asked: URLSearchParams[] = [];
  const accounts = [...options.accounts];
  const now = () => Math.floor(Date.now() / 1000);

  const sign = async (claims: JWTPayload) => {
    if (twist.unsigned) {
      const part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
      return `${part({ alg: "none", typ: "JWT" })}.${part(claims)}.`;
    }
    const alg = twist.hs256 ? "HS256" : "RS256";
    const by: KeyObject | Uint8Array = twist.hs256
      ? new TextEncoder().encode(STAND_IN.secret)
      : twist.wrongKey
        ? newKey().privateKey
        : key.privateKey;
    return new SignJWT(claims).setProtectedHeader({ alg, typ: "JWT", kid: key.kid }).sign(by);
  };

  /** Whether the app proved it's itself. */
  async function isTheApp(form: URLSearchParams, authorization: string | undefined) {
    if (options.certificate) {
      const { publicKey, raw } = new X509Certificate(options.certificate);
      try {
        const { protectedHeader } = await jwtVerify(form.get("client_assertion") ?? "", publicKey, {
          algorithms: ["PS256"],
          audience: `${issuer}/token`,
          issuer: STAND_IN.clientId,
          subject: STAND_IN.clientId,
          requiredClaims: ["jti", "exp"],
        });
        const thumbprint = createHash("sha256").update(raw).digest("base64url");
        return protectedHeader["x5t#S256"] === thumbprint && !form.has("client_secret");
      } catch {
        return false;
      }
    }
    if (options.basic) {
      const sent = Buffer.from((authorization ?? "").replace("Basic ", ""), "base64").toString();
      const [id, secret] = sent.split(":").map((half) => new URLSearchParams(`v=${half}`).get("v"));
      return id === STAND_IN.clientId && secret === STAND_IN.secret;
    }
    return form.get("client_secret") === STAND_IN.secret;
  }

  async function token(form: URLSearchParams, authorization: string | undefined) {
    if (twist.tokenAnswer) return twist.tokenAnswer;
    const refuse = (error: string, code: string) => ({
      status: 400,
      body: { error, error_description: `${code}: names someone@example.org` },
    });
    if (!(await isTheApp(form, authorization))) return refuse("invalid_client", "AADSTS7000215");
    const code = codes.get(form.get("code") ?? "");
    codes.delete(form.get("code") ?? "");
    const challenge = createHash("sha256")
      .update(form.get("code_verifier") ?? "")
      .digest("base64url");
    if (
      !code ||
      form.get("grant_type") !== "authorization_code" ||
      form.get("redirect_uri") !== options.redirectUri ||
      code.ask.get("code_challenge") !== challenge
    ) {
      return refuse("invalid_grant", "AADSTS70008");
    }
    const { account, authTime, ask } = code;
    const idToken = await sign({
      iss: issuer,
      aud: STAND_IN.clientId,
      // Entra puts these a few minutes back.
      iat: now() - 300,
      nbf: now() - 300,
      exp: now() + 3600,
      sub: `pairwise-${account.oid}`,
      oid: account.oid,
      tid: STAND_IN.tenant,
      name: account.name,
      preferred_username: account.username,
      nonce: ask.get("nonce"),
      ver: "2.0",
      ...(account.roles ? { roles: account.roles } : {}),
      ...(options.noAuthTime ? {} : { auth_time: authTime }),
      // Once an administrator adds the claim. A context is only named when it's asked for.
      amr: ["pwd", "mfa"],
      ...contextOf(ask),
      ...twist.claims,
    });
    return { status: 200, body: { token_type: "Bearer", id_token: idToken } };
  }

  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (chunk: Buffer) => (body += chunk.toString()));
    req.on("end", () => {
      void (async () => {
        const url = new URL(req.url ?? "/", issuer);
        const path = url.pathname.replace(`/${STAND_IN.tenant}/v2.0`, "");
        const send = (status: number, answer: unknown) => {
          res.writeHead(status, { "Content-Type": "application/json" });
          res.end(JSON.stringify(answer));
        };
        if (path === "/.well-known/openid-configuration") {
          send(200, {
            issuer,
            authorization_endpoint: `${issuer}/authorize`,
            token_endpoint: `${issuer}/token`,
            jwks_uri: `${issuer}/keys`,
            ...(options.basic
              ? {}
              : {
                  token_endpoint_auth_methods_supported: ["client_secret_post", "private_key_jwt"],
                }),
          });
          return;
        }
        if (path === "/keys") {
          if (twist.keysDown) {
            send(503, {});
            return;
          }
          const jwk = await exportJWK(key.publicKey);
          send(200, { keys: [{ ...jwk, kid: key.kid, use: "sig", alg: "RS256" }] });
          return;
        }
        if (path === "/token" && req.method === "POST") {
          const answer = await token(new URLSearchParams(body), req.headers.authorization);
          send(answer.status, answer.body);
          return;
        }
        if (path !== "/authorize") {
          send(404, {});
          return;
        }

        const ask = url.searchParams;
        const page = (status: number, words: string) => {
          res.writeHead(status, {
            "Content-Type": "text/html",
            // As a careful provider would: whoever opened this window can't reach into it.
            "Cross-Origin-Opener-Policy": "same-origin",
          });
          res.end(`<!doctype html><html lang="en"><title>Stand-in sign-in</title>${words}</html>`);
        };
        if (
          ask.get("client_id") !== STAND_IN.clientId ||
          ask.get("redirect_uri") !== options.redirectUri ||
          ask.get("code_challenge_method") !== "S256"
        ) {
          page(400, "<h1>This app isn't set up here.</h1>");
          return;
        }
        const back = (answer: Record<string, string>, cookie?: string) => {
          const to = new URL(options.redirectUri);
          const state = ask.get("state") ?? "";
          for (const [name, value] of Object.entries({ ...answer, state }))
            to.searchParams.set(name, value);
          res.writeHead(302, {
            Location: to.href,
            ...(cookie ? { "Set-Cookie": `standin=${cookie}; Path=/; HttpOnly` } : {}),
          });
          res.end();
        };
        const give = (account: Account, authTime: number, cookie?: string) => {
          const code = randomBytes(24).toString("base64url");
          codes.set(code, { account, authTime, ask });
          back({ code }, cookie);
        };

        const picked = accounts.find((each) => each.oid === ask.get("pick"));
        if (ask.get("pick") === "nobody") {
          back({ error: "access_denied", error_description: "the user canceled" });
          return;
        }
        const [oid, since] = (/standin=([^;]+)/.exec(req.headers.cookie ?? "")?.[1] ?? "").split(
          ".",
        );
        const here = accounts.find((each) => each.oid === oid);
        const forced = ask.get("prompt") === "login" || ask.get("max_age") === "0";
        if (picked) {
          // Picking the account they're already in proves nothing new.
          const authTime = picked === here && !forced ? Number(since) : now();
          give(picked, authTime, `${picked.oid}.${String(authTime)}`);
          return;
        }
        asked.push(new URLSearchParams(ask));
        if (here && !forced && ask.get("prompt") !== "select_account") {
          give(here, Number(since));
          return;
        }
        const link = (pick: string, words: string) => {
          const to = new URL(url);
          to.searchParams.set("pick", pick);
          return `<li><a href="${html(to.href)}">${html(words)}</a></li>`;
        };
        page(
          200,
          `<h1>Sign in to your organisation</h1><ul>${accounts
            .map((each) => link(each.oid, each.name))
            .join("")}${link("nobody", "Cancel")}</ul>`,
        );
      })();
    });
  });
  await new Promise<void>((done) => server.listen(options.port ?? 0, "127.0.0.1", done));
  const { port } = server.address() as AddressInfo;
  const issuer = `http://127.0.0.1:${String(port)}/${STAND_IN.tenant}/v2.0`;

  return {
    issuer,
    asked,
    accounts,
    /** The settings that point arch-desk at it. */
    env: {
      SSO_ISSUER: issuer,
      SSO_TENANT_ID: STAND_IN.tenant,
      SSO_CLIENT_ID: STAND_IN.clientId,
      ...(options.certificate ? {} : { SSO_CLIENT_SECRET: STAND_IN.secret }),
    },
    twist(next: Twist) {
      twist = next;
    },
    /** Starts signing with a new key, and stops publishing the old one. */
    rotate() {
      key = newKey();
    },
    /** Signs in there as someone, or cancels. Answers with where the browser is sent back to. */
    async pick(address: string, oid: string): Promise<URL> {
      const to = new URL(address);
      asked.push(new URLSearchParams(to.searchParams));
      to.searchParams.set("pick", oid);
      const response = await fetch(to, { redirect: "manual" });
      const location = response.headers.get("location");
      if (!location) throw new Error(`The stand-in refused it: ${String(response.status)}`);
      return new URL(location);
    },
    close: () =>
      new Promise<void>((done) => {
        server.close(() => {
          done();
        });
        server.closeAllConnections();
      }),
  };
}
export type FakeProvider = Awaited<ReturnType<typeof fakeProvider>>;

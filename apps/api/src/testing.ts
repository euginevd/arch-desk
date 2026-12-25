import { createHash, generateKeyPairSync, randomBytes, sign } from "node:crypto";
import { isoCBOR } from "@simplewebauthn/server/helpers";
import { PGlite } from "@electric-sql/pglite";
import type { Db } from "./db.ts";
import { migrate } from "./db.ts";
import { seedDemo } from "./seed.ts";
import { openRows, sealParams, type Vault, vault } from "./vault.ts";

/** The tests seal what production seals, so a query that can't live with it fails here. */
export const TEST_VAULT = vault("a data key for tests, long enough to use");

/** An empty in-process Postgres, or one that starts from a saved copy. */
export function pglite(pg = new PGlite(), keys: Vault | null = TEST_VAULT): Db {
  const wrap = (client: Pick<PGlite, "query" | "exec">): Pick<Db, "query" | "exec"> => ({
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- the caller names its row type
    async query<T>(sql: string, params: unknown[] = []) {
      const result = await client.query<T>(sql, sealParams(keys, params));
      return { rows: openRows(keys, result.rows) };
    },
    async exec(sql: string) {
      await client.exec(sql);
    },
  });
  const db: Db = {
    ...wrap(pg),
    transaction: (work) =>
      pg.transaction((tx) => {
        const inner: Db = {
          ...wrap(tx),
          transaction: (nested) => nested(inner),
          close: () => Promise.resolve(),
        };
        return work(inner);
      }),
    close: () => pg.close(),
  };
  return db;
}

/**
 * A fresh in-process Postgres for each test that needs one: migrated and seeded, the same SQL as
 * production. Each worker migrates once and copies that, because migrating takes over a second.
 */
export async function testDb(keys: Vault | null = TEST_VAULT): Promise<Db> {
  return pglite(await testPg(), keys);
}

/** The same, before anything wraps it: for a test that looks at what's really stored. */
export async function testPg(): Promise<PGlite> {
  saved ??= (async () => {
    const pg = new PGlite();
    const db = pglite(pg);
    await migrate(db);
    await seedDemo(db);
    const copy = await pg.dumpDataDir("none");
    await db.close();
    return copy;
  })();
  const pg = new PGlite({ loadDataDir: await saved });
  if (process.env["VITEST"]) await closeAfterTest(pg);
  return pg;
}

/**
 * Close it when its test ends. Each one holds well over 100 MB, so a file that left them open ran
 * a small machine out of memory. One opened outside a test is shared, so it stays open.
 */
async function closeAfterTest(pg: PGlite) {
  const { onTestFinished } = await import("vitest");
  try {
    onTestFinished(async () => {
      if (!pg.closed) await pg.close();
    });
  } catch {
    // Not in a test, so it belongs to the whole file.
  }
}
let saved: Promise<Blob> | undefined;

/**
 * The same database, until it's cut. After that every query fails, so whatever was using it can
 * neither save nor clean up: what a killed worker leaves behind.
 */
export function cuttable(db: Db): { db: Db; cut: () => void } {
  let gone = false;
  const alive = <T>(work: () => Promise<T>) =>
    gone ? Promise.reject(new Error("The connection was cut.")) : work();
  return {
    db: {
      query: (sql, params) => alive(() => db.query(sql, params)),
      exec: (sql) => alive(() => db.exec(sql)),
      transaction: (work) => alive(() => db.transaction(work)),
      close: () => Promise.resolve(),
    },
    cut: () => {
      gone = true;
    },
  };
}

/** A repository the fake GitHub serves. */
export interface FakeRepo {
  /** The app's installation on it, or null when the app isn't installed. */
  installation: number | null;
  /** GitHub refuses to read it, as it does after too many calls. */
  limited?: boolean;
  /** Paths in `contents` that are links, not files. */
  links?: string[];
  refs: Record<string, string>;
  files: string[];
  readme: string | null;
  /** Files below the root, by path, for the mapper to read. */
  contents?: Record<string, string>;
}

/**
 * A stand-in for GitHub's REST API, enough for the GitHub App client: it checks the app's
 * signed JWT, hands out repository tokens and serves commits, the file list and the README.
 */
export async function fakeGitHub(repos: Record<string, FakeRepo>) {
  const { createServer } = await import("node:http");
  const { generateKeyPairSync } = await import("node:crypto");
  const { jwtVerify } = await import("jose");
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const pem = privateKey.export({ type: "pkcs1", format: "pem" }).toString();
  const tokens = new Map<string, string>();
  const tokenRequests: unknown[] = [];

  /** Codes from making the app, each good once. */
  const codes = new Set<string>();
  let deleted = false;

  const server = createServer((req, res) => {
    const send = (status: number, body: unknown, raw = false): true => {
      res.writeHead(status, { "Content-Type": raw ? "text/plain" : "application/json" });
      res.end(raw ? String(body) : JSON.stringify(body));
      return true;
    };
    let body = "";
    req.on("data", (chunk: Buffer) => (body += chunk.toString()));
    req.on("end", () => {
      void (async () => {
        const url = new URL(req.url ?? "/", "http://github.test");
        const auth = (req.headers.authorization ?? "").replace(/^Bearer /, "");
        const asApp = async () => {
          try {
            await jwtVerify(auth, publicKey, { issuer: "12345" });
            return true;
          } catch {
            return false;
          }
        };
        if (url.pathname === "/app") {
          return !deleted && (await asApp())
            ? send(200, { slug: "arch-desk-example" })
            : send(401, { message: "Bad credentials" });
        }
        const account = /^\/users\/([^/]+)$/.exec(url.pathname);
        if (account?.[1]) {
          const login = Object.keys(repos)
            .map((name) => name.split("/")[0] ?? "")
            .find((name) => name.toLowerCase() === account[1]?.toLowerCase());
          return login
            ? send(200, { login, type: login.includes("org") ? "Organization" : "User" })
            : send(404, { message: "Not Found" });
        }
        const made = /^\/app-manifests\/([^/]+)\/conversions$/.exec(url.pathname);
        if (made?.[1] && req.method === "POST") {
          if (!codes.delete(made[1])) return send(404, { message: "Not Found" });
          deleted = false;
          const owner = { login: Object.keys(repos)[0]?.split("/")[0] };
          return send(201, {
            ...{ id: 12345, slug: "arch-desk-example", owner, pem },
            ...{ client_secret: "not kept", webhook_secret: null },
          });
        }
        const install = /^\/repos\/([^/]+\/[^/]+)\/installation$/.exec(url.pathname);
        if (install?.[1]) {
          if (!(await asApp())) return send(401, { message: "Bad credentials" });
          const repo = repos[install[1]];
          return repo?.installation
            ? send(200, { id: repo.installation })
            : send(404, { message: "Not Found" });
        }
        if (url.pathname === "/app/installations") {
          if (!(await asApp())) return send(401, { message: "Bad credentials" });
          const ids = Object.values(repos).flatMap((repo) => repo.installation ?? []);
          return send(
            200,
            [...new Set(ids)].map((id) => ({ id })),
          );
        }
        if (url.pathname === "/installation/repositories") {
          const id = /^list:(\d+)$/.exec(tokens.get(auth) ?? "")?.[1];
          if (!id) return send(401, { message: "Bad credentials" });
          const names = Object.keys(repos).filter(
            (name) => String(repos[name]?.installation) === id,
          );
          const at = (Number(url.searchParams.get("page")) - 1) * 100;
          return send(200, {
            repositories: names.slice(at, at + 100).map((full_name) => ({
              ...{ full_name, default_branch: Object.keys(repos[full_name]?.refs ?? {})[0] },
            })),
          });
        }
        const access = /^\/app\/installations\/(\d+)\/access_tokens$/.exec(url.pathname);
        if (access?.[1] && req.method === "POST") {
          if (!(await asApp())) return send(401, { message: "Bad credentials" });
          const asked = JSON.parse(body || "{}") as { repositories?: string[] };
          tokenRequests.push(asked);
          if (!asked.repositories) {
            const token = `ghs_${Math.random().toString(36).slice(2)}`;
            tokens.set(token, `list:${access[1]}`);
            return send(201, { token });
          }
          const entry = Object.entries(repos).find(
            ([name, repo]) =>
              String(repo.installation) === access[1] &&
              asked.repositories?.[0] === name.split("/")[1],
          );
          if (!entry) return send(404, { message: "Not Found" });
          const token = `ghs_${Math.random().toString(36).slice(2)}`;
          tokens.set(token, entry[0]);
          return send(201, { token });
        }
        const read = /^\/repos\/([^/]+\/[^/]+)\/(commits\/(.+)|contents(?:\/(.+))?|readme)$/.exec(
          url.pathname,
        );
        if (read?.[1]) {
          const name = read[1];
          const repo = repos[name];
          if (repo?.limited) {
            res.setHeader("X-RateLimit-Remaining", "0");
            return send(403, { message: "API rate limit exceeded" });
          }
          if (!repo || tokens.get(auth) !== name) return send(404, { message: "Not Found" });
          if (read[3]) {
            const ref = decodeURIComponent(read[3]);
            const sha = repo.refs[ref] ?? (Object.values(repo.refs).includes(ref) ? ref : null);
            return sha ? send(200, { sha }) : send(422, { message: "No commit found" });
          }
          if (read[4]) {
            const at = decodeURIComponent(read[4]);
            const files = repo.contents ?? {};
            const text = files[at];
            if (text !== undefined) {
              return url.searchParams.get("ref") === Object.values(repo.refs)[0]
                ? send(200, text, true)
                : send(404, { message: "Not Found" });
            }
            const below = Object.keys(files).filter((file) => file.startsWith(`${at}/`));
            if (!below.length) return send(404, { message: "Not Found" });
            const names = new Map<string, string>();
            for (const file of below) {
              const [name, ...rest] = file.slice(at.length + 1).split("/");
              if (name) names.set(name, rest.length ? "dir" : "file");
            }
            return send(
              200,
              [...names].map(([name, type]) => ({
                name,
                type: repo.links?.includes(`${at}/${name}`) ? "symlink" : type,
                size: Buffer.byteLength(files[`${at}/${name}`] ?? ""),
              })),
            );
          }
          if (read[2] === "contents") {
            return send(
              200,
              repo.files.map((file) => ({ name: file, type: file.includes(".") ? "file" : "dir" })),
            );
          }
          return repo.readme === null
            ? send(404, { message: "Not Found" })
            : send(200, repo.readme, true);
        }
        send(404, { message: "Not Found" });
      })();
    });
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  return {
    apiUrl: `http://127.0.0.1:${String(port)}`,
    appId: "12345",
    privateKey: pem,
    /** What GitHub does when someone presses Create on the app's form: a code, good once. */
    create() {
      const code = randomBytes(8).toString("hex");
      codes.add(code);
      return code;
    },
    /** Someone deletes the app on GitHub. */
    remove() {
      deleted = true;
    },
    /** What each repository token was asked for. */
    tokenRequests,
    close: () =>
      new Promise<void>((done) => {
        server.close(() => {
          done();
        });
      }),
  };
}

/**
 * A software passkey for tests: what a phone or security key does, in code. It answers the
 * desk's registration and sign-in options with a P-256 key, as a real authenticator would.
 */
export function softPasskey(origin: string) {
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const jwk = publicKey.export({ format: "jwk" });
  const id = randomBytes(16);
  const b64 = (bytes: Uint8Array | string) => Buffer.from(bytes).toString("base64url");
  const sha = (bytes: Uint8Array | string) => createHash("sha256").update(bytes).digest();
  let counter = 0;
  const authData = (rpId: string, flags: number, extra: Uint8Array = new Uint8Array()) => {
    const count = Buffer.alloc(4);
    count.writeUInt32BE(counter);
    return Buffer.concat([sha(rpId), Buffer.from([flags]), count, extra]);
  };
  const client = (type: string, challenge: string) =>
    Buffer.from(JSON.stringify({ type, challenge, origin, crossOrigin: false }));
  return {
    id: b64(id),
    create(options: { challenge: string; rp: { id?: string } }) {
      const cose = isoCBOR.encode(
        new Map<number, number | Uint8Array>([
          [1, 2],
          [3, -7],
          [-1, 1],
          [-2, Buffer.from(jwk.x ?? "", "base64url")],
          [-3, Buffer.from(jwk.y ?? "", "base64url")],
        ]),
      );
      const length = Buffer.alloc(2);
      length.writeUInt16BE(id.length);
      const attested = Buffer.concat([Buffer.alloc(16), length, id, cose]);
      // User present, user verified, attested credential data included.
      const data = authData(options.rp.id ?? "localhost", 0x45, attested);
      const attestation = isoCBOR.encode(
        new Map<string, unknown>([
          ["fmt", "none"],
          ["attStmt", new Map()],
          ["authData", data],
        ]) as never,
      );
      return {
        id: b64(id),
        rawId: b64(id),
        type: "public-key",
        response: {
          clientDataJSON: b64(client("webauthn.create", options.challenge)),
          attestationObject: b64(attestation),
          transports: ["internal"],
        },
        clientExtensionResults: {},
      };
    },
    get(options: { challenge: string; rpId?: string }, { verified = true } = {}) {
      counter++;
      const data = authData(options.rpId ?? "localhost", verified ? 0x05 : 0x01);
      const clientData = client("webauthn.get", options.challenge);
      const signature = sign("sha256", Buffer.concat([data, sha(clientData)]), privateKey);
      return {
        id: b64(id),
        rawId: b64(id),
        type: "public-key",
        response: {
          clientDataJSON: b64(clientData),
          authenticatorData: b64(data),
          signature: b64(signature),
        },
        clientExtensionResults: {},
      };
    },
  };
}

/** Someone still in the architect's old role, from before there were four. Answers their id. */
export async function oldArchitect(db: Db): Promise<string> {
  await db.query(
    "INSERT INTO people (id, name, email) VALUES ('p-chief', 'Robin Shaw', 'robin@financialgroup.example') ON CONFLICT DO NOTHING",
  );
  await db.query(
    "INSERT INTO person_roles (person_id, org_id, role) VALUES ('p-chief', 'health-assist', 'chief_architect') ON CONFLICT DO NOTHING",
  );
  return "p-chief";
}

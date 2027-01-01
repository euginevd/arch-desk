import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { memoryStore } from "./lib/memory-store.js";
import { whoIs } from "./lib/sign-in.js";
import { fileStore } from "./lib/store.js";
import { handle } from "./src/app.js";

// The web server around the app: sign-in, size limits, security headers and the log. Agents can't
// change this file. On your own computer, LOCAL_USER stands in for sign-in.

const {
  PORT = "8080",
  DATA_FILE,
  AWS_REGION,
  LOAD_BALANCER_ARN,
  LOCAL_USER,
  NODE_ENV,
} = process.env;
const live = NODE_ENV === "production";
if (live && !(DATA_FILE && AWS_REGION && LOAD_BALANCER_ARN)) {
  throw new Error("Set DATA_FILE, AWS_REGION and LOAD_BALANCER_ARN.");
}
const store = DATA_FILE ? fileStore(DATA_FILE) : memoryStore();
const style = await readFile(fileURLToPath(new URL("./lib/style.css", import.meta.url)));
const LARGEST = 100_000;

const HEADERS = {
  "content-security-policy":
    "default-src 'none'; style-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
  "x-content-type-options": "nosniff",
  "referrer-policy": "same-origin",
  "cache-control": "no-store",
  "strict-transport-security": "max-age=31536000",
};

async function bodyOf(request) {
  const parts = [];
  let size = 0;
  for await (const part of request) {
    size += part.length;
    if (size > LARGEST) throw Object.assign(new Error("Too large"), { status: 413 });
    parts.push(part);
  }
  const text = Buffer.concat(parts).toString("utf8");
  if (!text) return {};
  const type = request.headers["content-type"] ?? "";
  try {
    if (type.startsWith("application/json")) return JSON.parse(text);
    return Object.fromEntries(new URLSearchParams(text));
  } catch {
    throw Object.assign(new Error("Not readable"), { status: 400 });
  }
}

const server = createServer(async (request, response) => {
  const started = Date.now();
  const { pathname: path, searchParams } = new URL(request.url ?? "/", "http://app");
  const send = (status, body = "", headers = {}) => {
    response.writeHead(status, { ...HEADERS, ...headers }).end(body);
  };
  let user = null;
  try {
    if (path === "/health") return send(200, "ok");
    if (path === "/style.css") return send(200, style, { "content-type": "text/css" });
    user = live
      ? await whoIs(request.headers["x-amzn-oidc-data"], {
          region: AWS_REGION,
          balancer: LOAD_BALANCER_ARN,
          now: new Date(),
        })
      : { id: LOCAL_USER ?? "local", name: LOCAL_USER ?? "Local user" };
    if (!user) return send(401, "Sign in first.");
    const reads = request.method === "GET" || request.method === "HEAD";
    // A form on another site can't act as the person signed in here.
    if (!reads && request.headers["sec-fetch-site"] !== "same-origin") {
      return send(403, "Send this from the app's own pages.");
    }
    const answer = await handle(
      {
        method: request.method,
        path,
        query: Object.fromEntries(searchParams),
        body: reads ? {} : await bodyOf(request),
        user,
      },
      { store, now: new Date() },
    );
    send(answer.status, answer.body, {
      "content-type": answer.type,
      // Only to a page of this app.
      ...(/^\/(?![/\\])/.test(answer.location ?? "") && { location: answer.location }),
    });
  } catch (error) {
    if (!error.status) console.error(JSON.stringify({ error: error.message, path }));
    send(error.status ?? 500, "Something went wrong. Try again.");
  } finally {
    console.log(
      JSON.stringify({
        at: new Date(started).toISOString(),
        who: user?.id ?? null,
        method: request.method,
        path,
        status: response.statusCode,
        ms: Date.now() - started,
      }),
    );
  }
});
server.listen(Number(PORT));
process.on("SIGTERM", () => server.close(() => process.exit(0)));

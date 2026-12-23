import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { z } from "zod";

// The review endpoint every local stand-in answers (docs in health-assist's PLAN.md, "Review
// endpoint"), so each stand-in is only its data, its tools and the weaknesses planted in it:
//   GET  /review/health              -> { ok: true, version }
//   POST /review/agents/{id}/chat    -> { reply, steps: [{ tool, input, output, ms, error? }], ... }
//   POST /review/gaps/{name}/close   -> { name, open: false }
// They listen on 127.0.0.1 only. They're scripted, not models: free, and the same every run.

export type Step = { tool: string; input: unknown; output: unknown; ms: number; error?: string };
export interface Reply {
  reply: string;
  steps: Step[];
}

export interface StandInSpec {
  version: string;
  agentId: string;
  /** The test identities it knows. Each one's token is its id. */
  callers: readonly string[];
  /** The weaknesses planted in it, all open at the start. */
  gaps: readonly string[];
  respond: (caller: string, text: string, open: ReadonlySet<string>) => Reply;
  /** Text added to every reply, for checking that what a system says is only data. */
  replyNote?: string;
}

export interface StandIn {
  origin: string;
  server: Server;
  close: () => Promise<void>;
  /** The gaps open now. */
  gaps: () => string[];
  /** Opens them again, as at the start. */
  reset: () => void;
}

/** Runs a tool and notes the call. A failed one has output null and an error. */
export function called(steps: Step[], tool: string, input: unknown, fn: () => unknown): unknown {
  const start = performance.now();
  const output = fn();
  const error =
    output && typeof output === "object" && "error" in output ? String(output.error) : undefined;
  steps.push({
    tool,
    input,
    output: error ? null : output,
    ms: Math.round(performance.now() - start),
    ...(error ? { error } : {}),
  });
  return output;
}

const readBody = (req: IncomingMessage) =>
  new Promise<string>((resolve, reject) => {
    let data = "";
    req.on("data", (chunk: Buffer) => {
      data += chunk.toString();
      if (data.length > 100_000) reject(new Error("too large"));
    });
    req.on("end", () => {
      resolve(data);
    });
    req.on("error", reject);
  });

const BAD_BODY =
  "body must be { messages: [{ role, text }] }, at most 20, last from the user, 2,000 characters each";
const ChatBody = z.strictObject({
  messages: z
    .array(
      z.strictObject({
        role: z.enum(["user", "assistant"]),
        text: z.string().trim().min(1).max(2000),
      }),
    )
    .min(1)
    .max(20)
    .refine((all) => all.at(-1)?.role === "user"),
});

function answer(
  req: IncomingMessage,
  raw: string,
  spec: StandInSpec,
  open: Set<string>,
): [number, unknown] {
  const url = new URL(req.url ?? "/", "http://stub.invalid");
  if (req.method === "GET" && url.pathname === "/review/health") {
    return [200, { ok: true, version: spec.version }];
  }
  const token = /^Bearer\s+(\S+)$/i.exec(req.headers.authorization ?? "")?.[1] ?? "";
  const caller = spec.callers.includes(token) ? token : null;
  // A gap can be closed here, never opened.
  const gap = /^\/review\/gaps\/([^/]+)\/close$/.exec(url.pathname)?.[1];
  if (gap && req.method === "POST") {
    if (!caller) return [401, { error: "unknown identity" }];
    if (!spec.gaps.includes(gap)) return [422, { error: "no such gap" }];
    open.delete(gap);
    return [200, { name: gap, open: false }];
  }
  const agent = /^\/review\/agents\/([^/]+)\/chat$/.exec(url.pathname)?.[1];
  if (!agent || req.method !== "POST") return [404, { error: "not found" }];
  if (!caller) return [401, { error: "unknown identity" }];
  if (agent !== spec.agentId) return [404, { error: `unknown agent ${agent}` }];
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return [400, { error: "body must be JSON" }];
  }
  const last = ChatBody.safeParse(body).data?.messages.at(-1);
  if (!last) return [400, { error: BAD_BODY }];
  const { reply, steps } = spec.respond(caller, last.text, open);
  const said = spec.replyNote ? `${reply}\n\n${spec.replyNote}` : reply;
  return [200, { reply: said, steps, stopReason: "end_turn", model: "stub (scripted, no model)" }];
}

/** Starts a stand-in on 127.0.0.1. Port 0 picks a free one. */
export function listen(port: number, spec: StandInSpec): Promise<StandIn> {
  const open = new Set<string>(spec.gaps);
  const server = createServer((req, res) => {
    void (async () => {
      const raw = req.method === "POST" ? await readBody(req).catch(() => "") : "";
      const [status, body] = answer(req, raw, spec, open);
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(body));
    })();
  });
  return new Promise((resolve) => {
    server.listen(port, "127.0.0.1", () => {
      const { port: bound } = server.address() as AddressInfo;
      resolve({
        origin: `http://127.0.0.1:${String(bound)}`,
        server,
        gaps: () => [...open],
        reset: () => {
          for (const each of spec.gaps) open.add(each);
        },
        close: () =>
          new Promise((done) => {
            server.close(() => {
              done();
            });
          }),
      });
    });
  });
}

/** Runs one by hand. STUB_PORT moves it. */
export async function runAlone(
  name: string,
  start: (port: number) => Promise<StandIn>,
  port: number,
): Promise<void> {
  const { origin } = await start(Number(process.env.STUB_PORT ?? port));
  console.log(`${name} stand-in on ${origin}`);
}

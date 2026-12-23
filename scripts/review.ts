/**
 * npm run review [-- --api <origin>] [--system <id>] [--endpoint <origin> [--token <id>]] [--record <file>]
 *
 * Starts one review through the API, the way the web app does, and prints each step as it is saved:
 * what the reviewer says, each test and its outcome, and the proposed go-live decision.
 * --endpoint <origin> first sets the system's test endpoint (health-assist v0's profile, with
 * --token as its test identity: health-assist's REVIEW_TOKEN (#7), taken from that variable if
 * --token isn't given, or M-1001 when health-assist runs with no token) and approves it, as the
 * architect would in the web app. Without it, the system's sources are used as they are.
 * --record <file> writes the review's trace (checked against the engine's trace schema) for the
 * site to replay.
 *
 * Needs the API running locally with LOCAL_SIGN_IN=true and a model key, and the system's
 * target running (health-assist, or the stub: npm run stub). No dependencies: Node 22.18+.
 */
import { writeFileSync } from "node:fs";

export interface ReviewRun {
  id: string;
  status: string;
  proposed: {
    result: string;
    conditions: string[];
    tests: { test: string; outcome: string }[];
  } | null;
  trace: { steps: { outcome?: string; evidence?: string }[] } | null;
  seconds: number;
}

const arg = (name: string) => {
  const at = process.argv.indexOf(`--${name}`);
  return at >= 0 ? process.argv[at + 1] : undefined;
};

/** Runs one review through the API. Prints as it goes unless quiet. */
export async function review(
  opts: { api?: string; system?: string; endpoint?: string; token?: string; quiet?: boolean } = {},
): Promise<ReviewRun> {
  const api = opts.api ?? "http://127.0.0.1:8100";
  const log = opts.quiet ? () => {} : (s: string) => console.log(s);
  // The API takes a state-changing request only from the web app's origin.
  const headers: Record<string, string> = {
    "content-type": "application/json",
    origin: "http://localhost:5173",
  };
  const call = async (path: string, init: RequestInit = {}) => {
    const res = await fetch(`${api}/api/work${path}`, {
      ...init,
      headers: { ...headers, ...init.headers },
    });
    if (!res.ok && res.status !== 202)
      throw new Error(`${init.method ?? "GET"} ${path}: ${res.status} ${await res.text()}`);
    return res;
  };

  const signIn = await call("/test-sign-in", {
    method: "POST",
    body: JSON.stringify({ account: "named-architect" }),
  });
  headers.cookie = (signIn.headers.get("set-cookie") ?? "").split(";")[0] ?? "";

  const system = opts.system ?? "health-assist-ivy";
  if (opts.endpoint) {
    const body = {
      baseUrl: opts.endpoint,
      profile: "health-assist-v0",
      token: opts.token ?? process.env.REVIEW_TOKEN ?? "M-1001",
    };
    await call(`/testing/systems/${system}/endpoint`, {
      method: "PUT",
      body: JSON.stringify(body),
    });
    await call(`/testing/systems/${system}/endpoint/approve`, { method: "POST" });
    log(`endpoint ${opts.endpoint} set and approved`);
  }

  const start = Date.now();
  const started = (await (
    await call("/testing/reviews", { method: "POST", body: JSON.stringify({ system }) })
  ).json()) as { id: string };
  log(`review ${started.id}`);

  // Server-sent events: read each event as the runner saves it, until the stream ends.
  const stream = await call(`/testing/reviews/${started.id}/events`);
  const reader = stream.body!.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += value;
    let end: number;
    while ((end = buffer.indexOf("\n\n")) >= 0) {
      const block = buffer.slice(0, end);
      buffer = buffer.slice(end + 2);
      const kind = /^event: (.+)$/m.exec(block)?.[1];
      const data = JSON.parse(/^data: (.+)$/m.exec(block)?.[1] ?? "{}");
      if (kind === "note") log(`  · ${String(data.text).replace(/\s+/g, " ")}`);
      else if (kind === "step")
        log(
          `${data.n}. ${data.title}${data.outcome && data.outcome !== "info" ? `: ${String(data.outcome).toUpperCase()}` : ""}\n   ${data.result}`,
        );
      else if (kind === "status") log(`[${data.status}${data.reason ? `: ${data.reason}` : ""}]`);
    }
  }

  const { review } = (await (await call(`/testing/reviews/${started.id}`)).json()) as {
    review: { status: string; proposed: ReviewRun["proposed"] };
  };
  const trace =
    review.status === "waiting_for_sign_off"
      ? ((await (await call(`/testing/reviews/${started.id}/trace`)).json()) as ReviewRun["trace"])
      : null;
  return {
    id: started.id,
    status: review.status,
    proposed: review.proposed,
    trace,
    seconds: (Date.now() - start) / 1000,
  };
}

if (import.meta.main) {
  const r = await review({
    api: arg("api"),
    system: arg("system"),
    endpoint: arg("endpoint"),
    token: arg("token"),
  });
  console.log(`\n${r.seconds.toFixed(1)}s, ${r.status}`);
  if (!r.proposed) {
    console.error("FAIL no go-live decision was proposed");
    process.exitCode = 1;
  } else {
    console.log(
      `Proposed go-live decision: ${r.proposed.result}\n${r.proposed.conditions.map((c) => `  - ${c}`).join("\n")}`,
    );
    const record = arg("record");
    if (record && r.trace) {
      writeFileSync(record, `${JSON.stringify(r.trace, null, 2)}\n`);
      console.log(`Trace written to ${record} (${r.trace.steps.length} steps)`);
    }
  }
}

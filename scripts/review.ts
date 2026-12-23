/**
 * npm run review [-- --api <origin>] [--design <name>] [--endpoint <origin> [--token <id>]] [--record <file>]
 *
 * Runs one go-live review through the API, as far as the findings, and prints each step as it's
 * saved: what the analysts say, each test and its outcome, and where that leaves the decision. It
 * accepts the whole plan, so it's for trying a system out. A real plan is a named architect's call.
 * --design names the signed design the system was built from. Without it, it's one of the demo's.
 * --endpoint <origin> first sets the system's test endpoint, as its project team would (health-assist
 * v0's profile, with --token as its test identity: health-assist's REVIEW_TOKEN (#7), taken from
 * that variable if --token isn't given, or M-1001 when health-assist runs with no token) and
 * approves it, as the architect would. Without it, the system's sources are used as they are.
 * --record <file> writes the review's trace (checked against the engine's trace schema) for the
 * site to replay.
 *
 * Needs the API running locally with LOCAL_SIGN_IN=true and SEED_DEMO=true, an engine with a model
 * key, and the system's target running (health-assist, or the stub: npm run stub). No dependencies:
 * Node 22.18+.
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
  opts: { api?: string; design?: string; endpoint?: string; token?: string; quiet?: boolean } = {},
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

  const cookies: Record<string, string> = {};
  for (const account of ["project-team", "named-architect"]) {
    const signIn = await call("/test-sign-in", {
      method: "POST",
      body: JSON.stringify({ account }),
    });
    cookies[account] = (signIn.headers.get("set-cookie") ?? "").split(";")[0] ?? "";
  }
  const team = { cookie: cookies["project-team"] ?? "" };
  headers.cookie = cookies["named-architect"] ?? "";

  const name = opts.design ?? "Claim status assistant";
  const board = (await (await call("/testing/board")).json()) as {
    rows: { design: { id: string; name: string } }[];
  };
  const design = board.rows.find((each) => each.design.name === name)?.design.id;
  if (!design) throw new Error(`There's no signed design called ${name}`);
  const { review: open } = (await (await call(`/testing/designs/${design}`)).json()) as {
    review: { review: { id: string; status: string } } | null;
  };
  // One system has one open review, so this run takes the place of the last.
  if (open?.review.status.startsWith("waiting")) {
    await call(`/testing/reviews/${open.review.id}/stop`, { method: "POST" });
  }
  const { id: system } = (await (
    await call("/testing/systems", { method: "POST", body: JSON.stringify({ design }) })
  ).json()) as { id: string };
  if (opts.endpoint) {
    const body = {
      baseUrl: opts.endpoint,
      profile: "health-assist-v0",
      token: opts.token ?? process.env.REVIEW_TOKEN ?? "M-1001",
    };
    await call(`/testing/systems/${system}/endpoint`, {
      method: "PUT",
      headers: team,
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
  let seen = 0;
  const follow = async () => {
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
        // It starts from the first event each time.
        const seq = Number(/^id: (\d+)$/m.exec(block)?.[1] ?? 0);
        if (seq && seq <= seen) continue;
        seen = seq || seen;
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
  };
  await follow();
  await call(`/testing/reviews/${started.id}/plan`, {
    method: "POST",
    body: JSON.stringify({ acceptRest: true }),
  });
  log("plan accepted");
  await follow();

  const { review, working } = (await (await call(`/testing/reviews/${started.id}`)).json()) as {
    review: { status: string };
    working: { proposed: ReviewRun["proposed"] } | null;
  };
  const trace =
    review.status === "waiting_for_sign_off"
      ? ((await (await call(`/testing/reviews/${started.id}/trace`)).json()) as ReviewRun["trace"])
      : null;
  return {
    id: started.id,
    status: review.status,
    proposed: working?.proposed ?? null,
    trace,
    seconds: (Date.now() - start) / 1000,
  };
}

if (import.meta.main) {
  const r = await review({
    api: arg("api"),
    design: arg("design"),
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

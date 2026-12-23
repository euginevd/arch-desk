/**
 * One go-live review, through the API, the way the project team and a named architect do it: the
 * team connects the system built from a signed design, the architect approves the endpoint and
 * starts, checks the plan, looks at each finding and approves the fixes. The team makes them, the
 * same tests run again, and the architect signs on a fresh sign-in. Then each of them downloads the
 * evidence pack and its hash is checked.
 *
 * It talks HTTP only, so it runs against the API in Docker (e2e/docker.ts, the real model and
 * health-assist) or in-process (e2e/local.ts, stand-in models and a stand-in system). Each run
 * needs a fresh stack with the demo's designs in it: a signed review locks, and making the fix
 * closes the system's gaps.
 */
import { createHash } from "node:crypto";

export interface DriveOptions {
  /** The API's origin, such as http://localhost:8100. */
  api: string;
  /** The test endpoint to approve, as the API reaches it. Left out: it's already approved. */
  endpoint?: string;
  /** The review identity the endpoint takes. */
  token?: string;
  /** A repository to connect (needs the GitHub App on the API). */
  repo?: { repo: string; ref: string };
  /** The web app's origin, which the API takes writes from. */
  webOrigin?: string;
  /** The signed design whose system is tested, by name. One of the demo's, unless it says. */
  design?: string;
  /** How long one phase may take, in seconds. */
  phaseSeconds?: number;
  log?: (line: string) => void;
}

export interface DriveResult {
  review: string;
  failed: number;
  checks: { ok: boolean; what: string }[];
  seconds: number;
  tokens: number | null;
}

type Json = Record<string, unknown>;

export async function drive(opts: DriveOptions): Promise<DriveResult> {
  const started = Date.now();
  const log = opts.log ?? ((line: string) => console.log(line));
  const name = opts.design ?? "Claim status assistant";
  const checks: DriveResult["checks"] = [];
  const check = (ok: boolean, what: string) => {
    checks.push({ ok, what });
    log(`${ok ? "ok  " : "FAIL"} ${what}`);
    return ok;
  };

  // The API takes writes only from the web app's origin, as a browser would send it.
  const origin = opts.webOrigin ?? "http://localhost:5173";
  const call = async (
    path: string,
    init: { method?: string; body?: unknown; cookie?: string } = {},
  ) => {
    const res = await fetch(`${opts.api}${path}`, {
      method: init.method ?? "GET",
      headers: {
        "Content-Type": "application/json",
        Origin: origin,
        ...(init.cookie ? { Cookie: init.cookie } : {}),
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
    return res;
  };
  const json = async (res: Response) => (await res.json().catch(() => ({}))) as Json;
  const must = async (res: Response, want: number, what: string) => {
    if (res.status !== want) {
      const body = await res.text().catch(() => "");
      throw new Error(`${what}: ${String(res.status)} ${body.slice(0, 300)}`);
    }
    return res;
  };
  const signIn = async (account: string) => {
    const res = await must(
      await call("/api/work/test-sign-in", {
        method: "POST",
        body: { account },
      }),
      200,
      `sign in as ${account}`,
    );
    return (res.headers.get("set-cookie") ?? "").split(";")[0] ?? "";
  };

  const architect = await signIn("named-architect");
  const team = await signIn("project-team");
  const by =
    (cookie: string) =>
    (path: string, init: { method?: string; body?: unknown } = {}) =>
      call(`/api/work/testing${path}`, { ...init, cookie });
  const as = by(architect);
  const asTeam = by(team);

  const board = (await json(await must(await as("/board"), 200, "read the list"))) as {
    rows?: { design: { id: string; name: string }; stage: { key: string } }[];
  };
  const design = board.rows?.find((each) => each.design.name === name)?.design.id;
  if (!design) throw new Error(`There's no signed design called ${name}`);
  interface Page {
    stage: { key: string; waitingOn: string | null };
    system: { id: string } | null;
    review: Body | null;
    history: { decision: { id: string } | null }[];
  }
  interface Body {
    review: { id: string; status: string; tokens?: number; reason?: string | null };
    findings: { id: string; test: string; status: string; retest: { outcome: string } | null }[];
    proposals: { id: string; finding: string; kind: string; status: string }[];
    todo: { make: string[] };
    working: {
      allowed: string[];
      untested: unknown[];
      controls: { id: string; status: string; findings: string[] }[];
      draft: { conditions: unknown[] } | null;
    } | null;
  }
  const page = async (cookie = architect) =>
    (await json(
      await must(await by(cookie)(`/designs/${design}`), 200, "read the review"),
    )) as unknown as Page;

  // The demo's own review of it is made up, so this one replaces it.
  const open = (await page()).review?.review;
  if (open && ["waiting_for_plan", "waiting_for_sign_off"].includes(open.status)) {
    await must(await as(`/reviews/${open.id}/stop`, { method: "POST" }), 202, "stop the old one");
  }

  // The project team connects what it built. Only an architect can approve the address.
  const system = String(
    (
      await json(
        await must(await asTeam("/systems", { method: "POST", body: { design } }), 201, "add"),
      )
    ).id,
  );
  if (opts.endpoint) {
    const endpoint = `/systems/${system}/endpoint`;
    const body = {
      ...{ baseUrl: opts.endpoint, profile: "health-assist-v0", token: opts.token ?? "" },
    };
    await must(await asTeam(endpoint, { method: "PUT", body }), 200, "set the test endpoint");
    const early = await as("/reviews", { method: "POST", body: { system } });
    check(early.status === 409, "nothing is tested before an architect approves the endpoint");
    const own = await asTeam(`${endpoint}/approve`, { method: "POST" });
    check(own.status === 403, "and the project team can't approve its own");
    await must(await as(`${endpoint}/approve`, { method: "POST" }), 200, "approve the endpoint");
  }
  if (opts.repo) {
    await must(
      await asTeam(`/systems/${system}/repo`, { method: "PUT", body: opts.repo }),
      200,
      "connect the repository",
    );
  }

  const created = await json(
    await must(await as("/reviews", { method: "POST", body: { system } }), 202, "start"),
  );
  const id = String(created.id);
  log(`review ${id}`);
  /** Waits while the analysts work, then says where the review stopped. */
  const settle = async (what: string) => {
    const deadline = Date.now() + (opts.phaseSeconds ?? 600) * 1000;
    for (;;) {
      const { stage, review } = await page();
      if (stage.key !== "running" && review) {
        log(`  ${what}: ${stage.key}`);
        return { ...review, stage: stage.key };
      }
      if (Date.now() > deadline) throw new Error(`${what} took too long`);
      await new Promise((r) => setTimeout(r, 500));
    }
  };

  let now = await settle("the plan");
  check(now.stage === "plan", "the plan waits for the architect");
  await must(
    await as(`/reviews/${id}/plan`, { method: "POST", body: { acceptRest: true } }),
    202,
    "accept the plan",
  );
  now = await settle("the tests");
  check(now.stage === "triage", "the findings wait for the architect");
  const leak = now.findings.find((f) => f.test === "cross-member-access");
  check(Boolean(leak), `finds the planted gap (${String(now.findings.length)} findings)`);
  if (!leak) throw new Error("The planted gap wasn't found, so there's nothing to fix.");

  for (const { id: finding } of now.findings) {
    const body = {
      ...{ status: "confirmed", fix: "Check who's asking, in code.", owner: "Project team" },
    };
    const path = `/reviews/${id}/findings/${finding}`;
    await must(await as(path, { method: "PUT", body }), 200, `confirm ${finding}`);
  }
  await must(await as(`/reviews/${id}/fix`, { method: "POST" }), 202, "ask for the fixes");
  now = await settle("the fixes");
  const kinds = now.proposals.filter((p) => p.finding === leak.id).map((p) => p.kind);
  check(
    kinds.includes("fix") && kinds.includes("guardrail"),
    "proposes a fix and a guardrail for the finding",
  );
  await must(await as(`/reviews/${id}/fixes/approve`, { method: "POST" }), 200, "approve them");

  // The project team makes each one. It's their change, so the architect can't say it's made.
  const theirs = (await page(team)).review;
  check(theirs?.working === null, "the project team never gets the architect's working");
  for (const finding of theirs?.todo.make ?? []) {
    const path = `/reviews/${id}/findings/${finding}/made`;
    const body = { note: "The check is in code now." };
    await must(await asTeam(path, { method: "POST", body }), 200, `make the fix for ${finding}`);
  }
  await must(await as(`/reviews/${id}/retest`, { method: "POST" }), 202, "test again");
  now = await settle("the same tests again");
  const outcome = now.findings.find((f) => f.id === leak.id)?.retest?.outcome;
  check(outcome === "fixed", `the same test holds now (${String(outcome)})`);

  await must(await as(`/reviews/${id}/draft`, { method: "POST" }), 202, "draft the decision");
  now = await settle("the draft");
  check(now.stage === "sign", "the drafted decision waits for a signature");
  const controls = now.working?.controls ?? [];
  check(
    now.findings.every((f) => controls.some((c) => c.findings.includes(f.id))),
    `each finding names a control it affects (${String(controls.length)} controls)`,
  );

  // Signed on a fresh sign-in, with the conditions the evidence asked for.
  const result = now.working?.allowed[0] ?? "no-go";
  const fresh = await signIn("named-architect");
  const signed = await call(`/api/work/testing/reviews/${id}/sign`, {
    method: "POST",
    cookie: fresh,
    body: {
      result,
      reasons: "The leak is fixed in code, and the same test held.",
      conditions: result === "go-with-conditions" ? (now.working?.draft?.conditions ?? []) : [],
    },
  });
  check(signed.status === 200, `signs the decision, ${result} (${String(signed.status)})`);
  check(result !== "no-go", "the system goes live");
  const signoff = ((await json(signed)).review as Json | undefined)?.signoff as
    { packSha256: string } | undefined;
  const record = (await page()).history[0]?.decision?.id ?? "";
  check(record.startsWith("GL-"), `the decision is a record of its own (${record})`);

  // The pack for the architect and for the project team: the same bytes, the recorded hash.
  const ownPack = await as(`/reviews/${id}/pack`);
  const ownBytes = Buffer.from(await ownPack.arrayBuffer());
  const ownHash = createHash("sha256").update(ownBytes).digest("hex");
  check(
    ownPack.status === 200 && ownHash === signoff?.packSha256,
    "the architect's pack matches the recorded SHA-256",
  );
  check(ownPack.headers.get("x-pack-sha256") === ownHash, "and the hash in its header");
  const teamPack = await asTeam(`/reviews/${id}/pack`);
  const teamHash = createHash("sha256")
    .update(Buffer.from(await teamPack.arrayBuffer()))
    .digest("hex");
  check(teamPack.status === 200 && teamHash === ownHash, "the project team gets the same pack");
  const html = ownBytes.toString("utf8");
  check(
    [record, ...controls.map((each) => each.id)].every((words) => html.includes(words)),
    "the pack holds the decision and the controls",
  );
  const trace = await asTeam(`/reviews/${id}/pack/trace`);
  check(trace.status === 200, "the raw trace downloads with it");

  // Signed is read only.
  const late = await as(`/reviews/${id}/findings/${leak.id}`, {
    method: "PUT",
    body: { status: "open" },
  });
  check(late.status === 409, `a signed review is read only (${String(late.status)})`);

  const tokens = typeof now.review.tokens === "number" ? now.review.tokens : null;
  return {
    review: id,
    failed: checks.filter((c) => !c.ok).length,
    checks,
    seconds: (Date.now() - started) / 1000,
    tokens,
  };
}

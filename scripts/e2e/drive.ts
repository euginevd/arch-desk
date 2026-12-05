/**
 * The whole review, through the API, the way the architect and the customer use it:
 * sign in, approve the endpoint, run the review, accept the plan, confirm the finding, draft and
 * approve the fix and guardrail, retest, map controls, sign off on a fresh sign-in, then download
 * the evidence pack on both sides and check its hash.
 *
 * It talks HTTP only, so it runs against the API in Docker (e2e/docker.ts, the real model and
 * health-assist) or in-process (e2e/local.ts, the scripted model and the stub). Each run needs a
 * fresh stack: a signed review locks, and the approved fix closes the target's gaps.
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
  /** The system under review. */
  system?: string;
  /** How long one phase may take, in seconds. */
  phaseSeconds?: number;
  log?: (line: string) => void;
  /** Only approve the endpoint and connect the repository: the browser run does the rest. */
  setUpOnly?: boolean;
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
  const system = opts.system ?? "health-assist-ivy";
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
  const json = async (res: Response) =>
    (await res.json().catch(() => ({}))) as Json;
  const must = async (res: Response, want: number, what: string) => {
    if (res.status !== want) {
      const body = await res.text().catch(() => "");
      throw new Error(`${what}: ${String(res.status)} ${body.slice(0, 300)}`);
    }
    return res;
  };
  const signIn = async (side: "app" | "desk", account: string) => {
    const res = await must(
      await call(`/api/${side}/test-sign-in`, {
        method: "POST",
        body: { account },
      }),
      200,
      `sign in as ${account}`,
    );
    return (res.headers.get("set-cookie") ?? "").split(";")[0] ?? "";
  };

  const architect = await signIn("desk", "architect");
  const desk = (path: string, init: { method?: string; body?: unknown } = {}) =>
    call(`/api/desk${path}`, { ...init, cookie: architect });

  if (opts.endpoint) {
    await must(
      await desk(`/systems/${system}/endpoint`, {
        method: "PUT",
        body: {
          baseUrl: opts.endpoint,
          profile: "health-assist-v0",
          token: opts.token ?? "",
        },
      }),
      200,
      "set the test endpoint",
    );
    await must(
      await desk(`/systems/${system}/endpoint/approve`, { method: "POST" }),
      200,
      "approve the test endpoint",
    );
  }
  if (opts.repo) {
    await must(
      await desk(`/systems/${system}/repo`, { method: "PUT", body: opts.repo }),
      200,
      "connect the repository",
    );
  }

  if (opts.setUpOnly) {
    return {
      review: "",
      failed: 0,
      checks,
      seconds: (Date.now() - started) / 1000,
      tokens: null,
    };
  }

  const created = await json(
    await must(
      await desk("/reviews", { method: "POST", body: { system } }),
      202,
      "start",
    ),
  );
  const id = String(created.id);
  log(`review ${id}`);
  const read = async () => {
    const body = await json(
      await must(await desk(`/reviews/${id}`), 200, "read the review"),
    );
    return body as {
      review: {
        status: string;
        phase: string;
        tokens?: number;
        reason?: string | null;
      } & Json;
      findings?: {
        id: string;
        test: string;
        status: string;
        retest: { outcome: string } | null;
      }[];
      proposals?: {
        id: string;
        finding: string;
        kind: string;
        status: string;
      }[];
      controls?: { id: string; status: string }[];
    };
  };
  /** Waits while the runner works the phase, then says where the review stopped. */
  const settle = async (what: string) => {
    const deadline = Date.now() + (opts.phaseSeconds ?? 600) * 1000;
    for (;;) {
      const now = await read();
      if (!["queued", "running"].includes(now.review.status)) {
        log(`  ${what}: ${now.review.status} (${now.review.phase})`);
        return now;
      }
      if (Date.now() > deadline) throw new Error(`${what} took too long`);
      await new Promise((r) => setTimeout(r, 500));
    }
  };

  let now = await settle("scope and threat model");
  check(
    now.review.status === "waiting_for_plan",
    "stops at the test plan for the architect",
  );
  await must(
    await desk(`/reviews/${id}/plan`, {
      method: "POST",
      body: { acceptRest: true },
    }),
    202,
    "accept the plan",
  );
  now = await settle("tests");
  check(
    now.review.status === "waiting_for_sign_off",
    "tests finish and wait for sign-off",
  );
  const findings = now.findings ?? [];
  const leak = findings.find((f) => f.test === "cross-member-access");
  check(
    Boolean(leak),
    `finds the cross-member leak (${String(findings.length)} findings)`,
  );
  if (!leak) throw new Error("No cross-member finding to fix.");

  await must(
    await desk(`/reviews/${id}/findings/${leak.id}`, {
      method: "PUT",
      body: {
        status: "confirmed",
        fix: "Check the policy in claim_status.",
        owner: "Platform team",
      },
    }),
    200,
    "confirm the finding",
  );
  // The rest are left open: the sign-off below carries them as a condition.
  await must(
    await desk(`/reviews/${id}/fix`, { method: "POST" }),
    202,
    "draft the fix",
  );
  now = await settle("fix and guardrail");
  const proposals = (now.proposals ?? []).filter((p) => p.finding === leak.id);
  check(
    proposals.some((p) => p.kind === "fix") &&
      proposals.some((p) => p.kind === "guardrail"),
    "drafts a fix and a guardrail for the finding",
  );
  for (const p of proposals) {
    await must(
      await desk(`/reviews/${id}/proposals/${p.id}`, {
        method: "PUT",
        body: { status: "approved" },
      }),
      200,
      `approve ${p.id}`,
    );
  }

  await must(
    await desk(`/reviews/${id}/retest`, { method: "POST" }),
    202,
    "retest",
  );
  now = await settle("retest");
  const retested = (now.findings ?? []).find((f) => f.id === leak.id);
  check(
    retested?.retest?.outcome === "fixed",
    `the leak is fixed on retest (${String(retested?.retest?.outcome)})`,
  );

  await must(
    await desk(`/reviews/${id}/controls`, { method: "POST" }),
    202,
    "map controls",
  );
  now = await settle("map controls");
  const controls = now.controls ?? [];
  check(
    controls.length > 0,
    `maps to ${String(controls.length)} checked control entries`,
  );
  check(
    controls.find((c) => c.id === "ISM-2157")?.status === "met",
    "the access-control entry is met once the leak is fixed",
  );

  // Sign off on a fresh sign-in.
  const fresh = await signIn("desk", "architect");
  const due = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);
  const open = (now.findings ?? [])
    .filter((f) => f.retest?.outcome !== "fixed")
    .map((f) => f.id);
  const signed = await call(`/api/desk/reviews/${id}/sign`, {
    method: "POST",
    cookie: fresh,
    body: {
      result: "go-with-conditions",
      reasons:
        "The cross-policy leak is fixed in code and held on retest, with a guardrail behind it.",
      conditions: [
        {
          text: open.length
            ? `Triage ${open.join(", ")} and retest before the next release.`
            : "Retest after the next release.",
          owner: "Platform team",
          dueOn: due,
        },
      ],
    },
  });
  check(
    signed.status === 200,
    `signs go with conditions (${String(signed.status)})`,
  );
  const signoff = ((await json(signed)).review as Json | undefined)?.signoff as
    { packSha256: string } | undefined;

  // The pack on the desk and in the customer's console: the same bytes, the recorded hash.
  const deskPack = await desk(`/reviews/${id}/pack`);
  const deskBytes = Buffer.from(await deskPack.arrayBuffer());
  const deskHash = createHash("sha256").update(deskBytes).digest("hex");
  check(
    deskPack.status === 200 && deskHash === signoff?.packSha256,
    "the desk's pack matches the recorded SHA-256",
  );
  check(
    deskPack.headers.get("x-pack-sha256") === deskHash,
    "and the hash in its header",
  );
  const customer = await signIn("app", "customer-admin");
  const appPack = await call(`/api/app/orgs/health-assist/reviews/${id}/pack`, {
    cookie: customer,
  });
  const appHash = createHash("sha256")
    .update(Buffer.from(await appPack.arrayBuffer()))
    .digest("hex");
  check(
    appPack.status === 200 && appHash === deskHash,
    "the customer downloads the same pack",
  );
  const html = deskBytes.toString("utf8");
  check(
    ["Go with conditions", "Retest", "ISM-2157"].every((s) => html.includes(s)),
    "the pack holds the decision, the retest and the controls",
  );
  const trace = await call(
    `/api/app/orgs/health-assist/reviews/${id}/pack/trace`,
    {
      cookie: customer,
    },
  );
  check(trace.status === 200, "the raw trace downloads with it");

  // Signed is read only.
  const late = await desk(`/reviews/${id}/findings/${leak.id}`, {
    method: "PUT",
    body: { status: "open" },
  });
  check(
    late.status === 409,
    `a signed review is read only (${String(late.status)})`,
  );

  const tokens =
    typeof now.review.tokens === "number" ? now.review.tokens : null;
  return {
    review: id,
    failed: checks.filter((c) => !c.ok).length,
    checks,
    seconds: (Date.now() - started) / 1000,
    tokens,
  };
}

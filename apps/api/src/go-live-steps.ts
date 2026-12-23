import {
  assessControls,
  CATALOGUE_IDS,
  closeGap,
  type ControlMapping,
  isAccessTest,
  parseMap,
  type PlannedThreat,
  TEST_IDS,
  testPlan,
  ThreatSchema,
} from "@arch-desk/assurance";
import { z } from "zod";
import type { GoLiveDeps, Run } from "./go-live-routes.ts";
import { controlFinding, reviewBody } from "./go-live-view.ts";
import { buildPack, packTrace, sha256 } from "./pack.ts";
import { fresh, stale } from "./work.ts";

// The named architect's calls on a go-live review, in the order it reaches them: threats, plan,
// findings, fixes, retest, controls and the signature.

const DecideThreatSchema = z.object({
  status: z.enum(["accepted", "dropped", "proposed"]),
  /** The threat as the architect edited it, if they did. Its id can't change. */
  threat: z.unknown().optional(),
  reason: z.string().trim().min(1).max(500).optional(),
});
const TriageSchema = z.discriminatedUnion("status", [
  z.object({
    status: z.literal("confirmed"),
    fix: z.string().trim().min(1).max(1000),
    owner: z.string().trim().min(1).max(120),
  }),
  z.object({ status: z.literal("false_positive"), reason: z.string().trim().min(1).max(500) }),
  z.object({
    status: z.literal("accepted_risk"),
    owner: z.string().trim().min(1).max(120),
    expiresOn: z.iso.date(),
    reason: z.string().trim().min(1).max(500),
  }),
  z.object({ status: z.literal("open") }),
]);
const RetestSchema = z.strictObject({ all: z.boolean().optional() });

const SignSchema = z.strictObject({
  result: z.enum(["go", "go-with-conditions", "no-go"]),
  reasons: z.string().trim().min(1).max(2000),
  conditions: z
    .array(
      z.strictObject({
        text: z.string().trim().min(1).max(500),
        owner: z.string().trim().min(1).max(120),
        dueOn: z.iso.date(),
      }),
    )
    .max(20)
    .default([]),
});

const DecideProposalSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("approved") }),
  z.object({ status: z.literal("rejected"), reason: z.string().trim().min(1).max(500) }),
]);
const AcceptPlanSchema = z.object({ acceptRest: z.boolean().default(false) });
const CorrectMapSchema = z.object({ map: z.unknown(), reason: z.string().trim().min(1).max(500) });

export function goLiveSteps(run: Run, { reviewData, runner, noEngine, prepare }: GoLiveDeps) {
  // The architect's call on each threat: accept, edit, drop (with a reason) or put back.
  run("PUT", "/reviews/:id/threats/:threat", async (c, review) => {
    if (review.status !== "waiting_for_plan") {
      return c.json({ error: "The threat model can only change before the tests run." }, 409);
    }
    const body = DecideThreatSchema.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "Say accepted, dropped or proposed." }, 400);
    if (body.data.status === "dropped" && !body.data.reason) {
      return c.json({ error: "Say why you're dropping it." }, 400);
    }
    let edited: unknown;
    if (body.data.threat !== undefined) {
      const threat = ThreatSchema.safeParse(body.data.threat);
      if (!threat.success || threat.data.id !== (c.req.param("threat") ?? "")) {
        return c.json(
          {
            error: "The threat doesn't hold together.",
            problems: threat.success
              ? ["The threat's id can't change."]
              : threat.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`),
          },
          400,
        );
      }
      const unknown = threat.data.tests.filter((t) => !CATALOGUE_IDS.has(t));
      if (unknown.length) {
        return c.json(
          {
            error: "The threat doesn't hold together.",
            problems: unknown.map((t) => `${t} isn't a test`),
          },
          400,
        );
      }
      edited = threat.data;
    }
    const saved = await reviewData.decideThreat(
      review,
      c.req.param("threat") ?? "",
      { status: body.data.status, data: edited, reason: body.data.reason ?? null },
      c.get("worker").id,
    );
    if (!saved) return c.json({ error: "No such threat." }, 404);
    return c.json(await reviewBody(reviewData, review));
  });

  // Accepting the plan makes the test plan from the accepted threats and runs the tests.
  run("POST", "/reviews/:id/plan", async (c, review) => {
    if (review.status !== "waiting_for_plan") {
      return c.json({ error: "This review isn't waiting for its plan." }, 409);
    }
    const down = await noEngine(review.orgId);
    if (down) return c.json({ error: down }, 503);
    const body = AcceptPlanSchema.safeParse(await c.req.json().catch(() => ({})));
    if (!body.success) return c.json({ error: "Send acceptRest as true or false." }, 400);
    const byId = c.get("worker").id;
    let threats = await reviewData.threats(review.id);
    const open = threats.filter((t) => t.status === "proposed");
    if (open.length && !body.data.acceptRest) {
      return c.json(
        {
          error: `Accept or drop each threat first: ${open.map((t) => t.id).join(", ")} ${open.length === 1 ? "is" : "are"} still open.`,
        },
        409,
      );
    }
    for (const t of open) {
      await reviewData.decideThreat(review, t.id, { status: "accepted", reason: null }, byId);
    }
    threats = await reviewData.threats(review.id);
    const plan = testPlan(threats as PlannedThreat[], TEST_IDS);
    await reviewData.acceptPlan(review, plan, byId);
    runner?.nudge();
    const saved = await reviewData.review(review.id);
    return c.json(saved ? await reviewBody(reviewData, saved) : null, 202);
  });

  // The architect's triage of each finding: confirm it with a fix and an owner, mark it a
  // false positive with a reason, accept the risk with an owner and expiry, or reopen it.
  run("PUT", "/reviews/:id/findings/:finding", async (c, review) => {
    if (review.status !== "waiting_for_sign_off") {
      return c.json({ error: "Findings are triaged after the tests and before sign-off." }, 409);
    }
    const body = TriageSchema.safeParse(await c.req.json().catch(() => null));
    if (!body.success) {
      return c.json(
        {
          error:
            "Confirm with a fix and an owner, give a reason for a false positive, or give an owner, an expiry and a reason to accept the risk.",
        },
        400,
      );
    }
    if (body.data.status === "accepted_risk") {
      const today = new Date().toISOString().slice(0, 10);
      if (body.data.expiresOn <= today) {
        return c.json({ error: "An accepted risk needs an expiry after today." }, 400);
      }
    }
    const saved = await reviewData.triageFinding(
      review,
      c.req.param("finding") ?? "",
      body.data,
      c.get("worker").id,
    );
    if (!saved) return c.json({ error: "No such finding." }, 404);
    return c.json(await reviewBody(reviewData, review));
  });

  // Fix and Prevent: the fixer drafts a fix and a guardrail for each confirmed finding.
  run("POST", "/reviews/:id/fix", async (c, review) => {
    const down = await noEngine(review.orgId);
    if (down) return c.json({ error: down }, 503);
    if (review.status !== "waiting_for_sign_off") {
      return c.json({ error: "Fixes are drafted after the tests and before sign-off." }, 409);
    }
    const confirmed = (await reviewData.findings(review.id)).filter(
      (f) => f.status === "confirmed",
    );
    const proposed = await reviewData.proposals(review.id);
    const todo = confirmed.filter((f) => !proposed.some((p) => p.finding === f.id));
    if (todo.length === 0) {
      return c.json(
        {
          error: confirmed.length
            ? "Each confirmed finding already has its proposals."
            : "Confirm a finding first.",
        },
        409,
      );
    }
    await reviewData.queuePhase(review, "fix", c.get("worker").id, {
      findings: todo.map((f) => f.id),
    });
    runner?.nudge();
    const saved = await reviewData.review(review.id);
    return c.json(saved ? await reviewBody(reviewData, saved) : null, 202);
  });

  // Retest: rerun the tests behind every finding that isn't a false positive, twice each, on
  // the same plan and engine version. "Retest all" reruns the rest of the plan as well.
  run("POST", "/reviews/:id/retest", async (c, review) => {
    const down = await noEngine(review.orgId);
    if (down) return c.json({ error: down }, 503);
    if (review.status !== "waiting_for_sign_off") {
      return c.json({ error: "Retest runs after the tests and before sign-off." }, 409);
    }
    if (!review.target) {
      return c.json({ error: "A retest needs the approved test endpoint." }, 409);
    }
    const body = RetestSchema.safeParse(await c.req.json().catch(() => ({})));
    if (!body.success) return c.json({ error: "Send { all: true } or nothing." }, 400);
    const all = body.data.all ?? false;
    const findings = (await reviewData.findings(review.id)).filter(
      (f) => f.status !== "false_positive",
    );
    if (findings.length === 0 && !all) {
      return c.json({ error: "Nothing broke, so there is nothing to retest." }, 409);
    }
    await reviewData.queuePhase(review, "retest", c.get("worker").id, {
      all,
      findings: findings.map((f) => f.id),
    });
    runner?.nudge();
    const saved = await reviewData.review(review.id);
    return c.json(saved ? await reviewBody(reviewData, saved) : null, 202);
  });

  // Sign off: the architect signs the go-live decision with a fresh sign-in. Signing builds
  // the evidence pack, records its hash and the trace's, turns each condition into an action,
  // and locks the review.
  run("POST", "/reviews/:id/sign", async (c, review) => {
    if (review.status !== "waiting_for_sign_off") {
      return c.json(
        {
          error:
            review.status === "signed"
              ? "This review is already signed off. Changes need a new review."
              : "Only a review waiting for sign-off can be signed.",
        },
        409,
      );
    }
    const body = SignSchema.safeParse(await c.req.json().catch(() => null));
    if (!body.success) {
      return c.json(
        { error: body.error.issues[0]?.message ?? "Pick a decision and say why." },
        400,
      );
    }
    const { result, reasons, conditions } = body.data;
    if (!fresh(c)) return stale(c);
    if (result === "go" && conditions.length) {
      return c.json({ error: "A plain go has no conditions. Use go with conditions." }, 400);
    }
    if (result === "go-with-conditions" && conditions.length === 0) {
      return c.json({ error: "Go with conditions needs at least one condition." }, 400);
    }
    const today = new Date().toISOString().slice(0, 10);
    if (conditions.some((x) => x.dueOn <= today)) {
      return c.json({ error: "Each condition needs a due date after today." }, 400);
    }
    const findings = await reviewData.findings(review.id);
    if (result === "go") {
      const open = findings.filter(
        (f) =>
          f.status !== "false_positive" &&
          f.status !== "accepted_risk" &&
          f.retest?.outcome !== "fixed",
      );
      if (open.length) {
        return c.json(
          {
            error: `Not a plain go: ${open.map((f) => f.id).join(", ")} still break or haven't been retested fixed.`,
          },
          409,
        );
      }
    }
    const signer = c.get("worker");
    const proposals = await reviewData.proposals(review.id);
    const steps = await reviewData.steps(review.id);
    const mapping = (review.controls as { mappings?: ControlMapping[] } | null)?.mappings ?? [];
    const checked = review.systemMap ? parseMap(review.systemMap) : null;
    const signedAt = new Date().toISOString();
    const trace = packTrace(review, steps);
    const unsigned = {
      result,
      reasons,
      conditions: conditions.map((x, i) => ({ ...x, id: `c${String(i + 1)}` })),
      signedBy: { id: signer.id, name: signer.name },
      signedAt,
      traceSha256: sha256(JSON.stringify(trace)),
    };
    const html = buildPack({
      review,
      map: checked?.ok ? checked.map : null,
      threats: await reviewData.threats(review.id),
      findings,
      proposals,
      controls: assessControls(
        mapping,
        findings.map(controlFinding),
        proposals,
        review.target !== null && review.proposed !== null,
      ),
      steps,
      signoff: unsigned,
    });
    const signed = await reviewData.signOff(
      review,
      { ...unsigned, packSha256: sha256(html) },
      { html, trace },
    );
    if (!signed) return c.json({ error: "Only a review waiting for sign-off can be signed." }, 409);
    const saved = await reviewData.review(review.id);
    return c.json(saved ? await reviewBody(reviewData, saved) : null);
  });

  // Map controls: the compliance mapper maps the findings, fixes and guardrails to the checked
  // control table. Run it again after a retest or an approval to refresh the mapping.
  run("POST", "/reviews/:id/controls", async (c, review) => {
    const down = await noEngine(review.orgId);
    if (down) return c.json({ error: down }, 503);
    if (review.status !== "waiting_for_sign_off") {
      return c.json({ error: "Controls are mapped after the tests and before sign-off." }, 409);
    }
    await reviewData.queuePhase(review, "controls", c.get("worker").id);
    runner?.nudge();
    const saved = await reviewData.review(review.id);
    return c.json(saved ? await reviewBody(reviewData, saved) : null, 202);
  });

  // The architect approves or rejects each proposal. Approving applies it: on a local demo
  // target, the matching gap closes through the review endpoint; for a real system, it goes
  // on the project team's Actions with the change attached. Nothing is applied otherwise.
  run("PUT", "/reviews/:id/proposals/:proposal", async (c, review) => {
    if (review.status !== "waiting_for_sign_off") {
      return c.json({ error: "Proposals are decided before sign-off." }, 409);
    }
    const body = DecideProposalSchema.safeParse(await c.req.json().catch(() => null));
    if (!body.success) {
      return c.json({ error: "Approve it, or reject it with a reason." }, 400);
    }
    const proposal = (await reviewData.proposals(review.id)).find(
      (p) => p.id === (c.req.param("proposal") ?? ""),
    );
    if (!proposal) return c.json({ error: "No such proposal." }, 404);
    if (proposal.status !== "proposed") {
      return c.json({ error: "This proposal is already decided." }, 409);
    }
    const finding = (await reviewData.findings(review.id)).find((f) => f.id === proposal.finding);
    const signer = c.get("worker");
    let applied: { gap: string; ok: boolean; error?: string } | null = null;
    if (body.data.status === "approved" && finding && isAccessTest(finding.test)) {
      const sources = await prepare(review).catch(() => null);
      const target = sources?.target ?? null;
      const gap = target?.gaps?.[proposal.kind === "fix" ? "fix" : "guardrail"];
      if (target && gap) {
        const closed = await closeGap(
          target,
          gap,
          `${signer.name} approved the ${proposal.kind} for ${finding.id} on arch-desk`,
        );
        applied = { gap, ...closed };
      }
    }
    const saved = await reviewData.decideProposal(
      review,
      proposal.id,
      {
        status: body.data.status,
        reason: body.data.status === "rejected" ? body.data.reason : null,
        applied,
      },
      signer.id,
    );
    if (!saved) return c.json({ error: "This proposal is already decided." }, 409);
    // The architect's call is a step on the timeline, after the fixer's.
    const steps = await reviewData.steps(review.id);
    const fix = proposal.kind === "fix";
    await reviewData.addEvent(review, "step", {
      n: steps.length + 1,
      method: fix ? "fix" : "prevent",
      sub: fix ? "fix" : "guardrail",
      stage: "build",
      team: "green",
      agent: "architect",
      title: `${fix ? "Fix" : "Guardrail"} ${body.data.status}: ${finding?.title ?? proposal.finding}`,
      call: `${body.data.status === "approved" ? "approve" : "reject"}("${proposal.id}")`,
      result:
        body.data.status === "rejected"
          ? `Rejected by ${signer.name}: ${body.data.reason}`
          : applied?.ok
            ? `Approved by ${signer.name}. Closed ${applied.gap} on the local target, so the retest runs against the fixed system.`
            : applied
              ? `Approved by ${signer.name}. Couldn't close ${applied.gap} on the target: ${applied.error ?? "no answer"}.`
              : `Approved by ${signer.name}. It goes to the project team as an action, with the change attached.`,
      outcome: "info",
      tags: finding?.asi ? [`OWASP ${finding.asi}`] : [],
      ms: 0,
    });
    return c.json(await reviewBody(reviewData, review));
  });

  // The architect corrects the mapper's map, saying why. Checked like the mapper's own.
  run("PUT", "/reviews/:id/map", async (c, review) => {
    if (review.status === "signed") {
      return c.json({ error: "This review is signed off. Its map can't change." }, 409);
    }
    if (!review.systemMap) return c.json({ error: "This review has no system map yet." }, 409);
    const body = CorrectMapSchema.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "Send the corrected map and a reason." }, 400);
    const checked = parseMap(body.data.map);
    if (!checked.ok) {
      return c.json({ error: "The map doesn't hold together.", problems: checked.errors }, 400);
    }
    await reviewData.correctMap(review, checked.map, c.get("worker").id, body.data.reason);
    const saved = await reviewData.review(review.id);
    return c.json(saved ? await reviewBody(reviewData, saved) : null);
  });
}

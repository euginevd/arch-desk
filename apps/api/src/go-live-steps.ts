import {
  closeGap,
  isFixedTest,
  parseMap,
  type PlannedThreat,
  testPlan,
  ThreatSchema,
  weaknessOf,
} from "@arch-desk/assurance";
import { ConditionSchema, GO_LIVE_RESULTS } from "@arch-desk/schemas";
import { z } from "zod";
import { inputGate } from "./gate.ts";
import { needFixes, toMake } from "./go-live-facts.ts";
import type { GoLiveDeps, Run } from "./go-live-routes.ts";
import { CantSign, signGoLive } from "./go-live-sign.ts";
import { reviewBody, testsHere } from "./go-live-view.ts";
import type { Review, ReviewProposal } from "./reviews.ts";
import { fresh, param, stale, type WorkContext, Words } from "./work.ts";
import { today } from "./today.ts";

// Each person's calls on a go-live review, in the order it reaches them: the plan, the findings, the
// fixes the project team makes, the retest, the draft and the signature.

const DecideThreatSchema = z.object({
  status: z.enum(["accepted", "dropped", "proposed"]),
  /** The threat as the reviewer edited it, if they did. Its id can't change. */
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

const MadeSchema = z.strictObject({ note: Words(1000) });
const SignSchema = z.strictObject({
  result: z.enum(GO_LIVE_RESULTS),
  reasons: Words(2000),
  conditions: z.array(ConditionSchema).max(40).default([]),
  /** Why the approved design itself was wrong, when that's what the tests showed. */
  designWrong: Words(1000).nullable().default(null),
});

const DecideProposalSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("approved") }),
  z.object({ status: z.literal("rejected"), reason: z.string().trim().min(1).max(500) }),
]);
const AcceptPlanSchema = z.object({ acceptRest: z.boolean().default(false) });
const CorrectMapSchema = z.object({ map: z.unknown(), reason: z.string().trim().min(1).max(500) });

export function goLiveSteps(run: Run, deps: GoLiveDeps) {
  const { db, reviewData, runner, noEngine, prepare } = deps;
  const gate = inputGate(db);
  /** The review as it stands now, for the person who asked. */
  const now = async (c: WorkContext, id: string, status: 200 | 202 = 200) => {
    const saved = await reviewData.review(id);
    return c.json(saved && (await reviewBody(db, saved, c.get("worker"))), status);
  };
  const id = (c: WorkContext) => c.get("worker").id;

  // The reviewer's call on each threat: accept, edit, drop (with a reason) or put back.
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
      const here = (await testsHere(db, review)).map((each) => each.id);
      const unknown = threat.data.tests.filter((t) => !here.includes(t));
      if (unknown.length) {
        return c.json(
          {
            error: "The threat doesn't hold together.",
            problems: unknown.map((t) => `${t} isn't a test this system can have`),
          },
          400,
        );
      }
      // Which of the design's threats it tests for isn't the editor's to change.
      const was = (await reviewData.threats(review.id)).find((each) => each.id === threat.data.id);
      edited = { ...threat.data, from: was?.from, level: was?.level };
    }
    const saved = await reviewData.decideThreat(
      review,
      c.req.param("threat") ?? "",
      { status: body.data.status, data: edited, reason: body.data.reason ?? null },
      id(c),
    );
    if (!saved) return c.json({ error: "No such threat." }, 404);
    return now(c, review.id);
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
    const byId = id(c);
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
    const fixed = (await testsHere(db, review)).map((each) => each.id).filter(isFixedTest);
    const plan = testPlan(threats as PlannedThreat[], fixed);
    await reviewData.acceptPlan(review, plan, byId);
    runner?.nudge();
    return now(c, review.id, 202);
  });

  // The reviewer's triage of each finding: confirm it with a fix and an owner, mark it a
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
      if (body.data.expiresOn <= today()) {
        return c.json({ error: "An accepted risk needs an expiry after today." }, 400);
      }
    }
    if (body.data.status === "confirmed") {
      // The analysts read the fix. It's theirs until the reviewer changes it.
      const all = await reviewData.findings(review.id);
      const was = all.find((each) => each.id === c.req.param("finding"));
      await gate.changed(c.get("worker"), "note", was, body.data.fix);
    }
    const saved = await reviewData.triageFinding(
      review,
      c.req.param("finding") ?? "",
      body.data,
      id(c),
    );
    if (!saved) return c.json({ error: "No such finding." }, 404);
    return now(c, review.id);
  });

  // The drafter drafts a fix and a guardrail for each confirmed finding.
  run("POST", "/reviews/:id/fix", async (c, review) => {
    const down = await noEngine(review.orgId);
    if (down) return c.json({ error: down }, 503);
    if (review.status !== "waiting_for_sign_off") {
      return c.json({ error: "Fixes are drafted after the tests and before sign-off." }, 409);
    }
    const findings = await reviewData.findings(review.id);
    const todo = needFixes(findings, await reviewData.proposals(review.id));
    if (todo.length === 0) {
      return c.json(
        {
          error: findings.some((each) => each.status === "confirmed")
            ? "Each confirmed finding already has a fix."
            : "Confirm a finding first.",
        },
        409,
      );
    }
    await reviewData.queuePhase(review, "fix", id(c), {
      findings: todo.map((f) => f.id),
    });
    runner?.nudge();
    return now(c, review.id, 202);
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
    await reviewData.queuePhase(review, "retest", id(c), {
      all,
      findings: findings.map((f) => f.id),
    });
    runner?.nudge();
    return now(c, review.id, 202);
  });

  // The drafter drafts the decision from the evidence, once the controls are matched and
  // the suppliers checked. When the evidence changes after that, it has to be drafted again before
  // anyone can sign.
  run("POST", "/reviews/:id/draft", async (c, review) => {
    const down = await noEngine(review.orgId);
    if (down) return c.json({ error: down }, 503);
    if (review.status !== "waiting_for_sign_off") {
      return c.json(
        { error: "The decision is drafted after the tests, and before it's signed." },
        409,
      );
    }
    const open = (await reviewData.findings(review.id)).filter((f) => f.status === "open");
    if (open.length) {
      const ids = open.map((each) => each.id).join(", ");
      return c.json({ error: `Look at each finding first: ${ids}.` }, 409);
    }
    await reviewData.queuePhase(review, "draft", id(c));
    runner?.nudge();
    return now(c, review.id, 202);
  });

  // The reviewer signs, with a fresh sign-in. That issues the record and the evidence pack,
  // turns each condition into an action, and locks the review.
  run("POST", "/reviews/:id/sign", async (c, review) => {
    const body = SignSchema.safeParse(await c.req.json().catch(() => null));
    if (!body.success) {
      return c.json(
        { error: body.error.issues[0]?.message ?? "Pick a decision and say why." },
        400,
      );
    }
    if (!fresh(c)) return stale(c);
    try {
      await signGoLive(db, review.id, c.get("worker"), body.data);
    } catch (error) {
      if (!(error instanceof CantSign)) throw error;
      return c.json({ error: error.message, reason: error.reason }, error.status);
    }
    return now(c, review.id);
  });

  /** One proposal decided, and a line for it on the timeline. */
  const decide = async (
    c: WorkContext,
    review: Review,
    proposal: ReviewProposal,
    reason: string | null,
  ) => {
    const status = reason === null ? ("approved" as const) : ("rejected" as const);
    const saved = await reviewData.decideProposal(review, proposal.id, { status, reason }, id(c));
    if (!saved) return false;
    const fix = proposal.kind === "fix";
    const by = c.get("worker").name;
    const finding = (await reviewData.findings(review.id)).find((f) => f.id === proposal.finding);
    await reviewData.addEvent(review, "step", {
      ...{ n: (await reviewData.steps(review.id)).length + 1, method: fix ? "fix" : "prevent" },
      ...{ sub: fix ? "fix" : "guardrail", stage: "build", team: "green", agent: "architect" },
      title: `${fix ? "Fix" : "Guardrail"} ${status}: ${finding?.title ?? proposal.finding}`,
      call: `${status === "approved" ? "approve" : "reject"}("${proposal.id}")`,
      result:
        reason === null
          ? `Approved by ${by}. The solution architect makes the change.`
          : `Rejected by ${by}: ${reason}`,
      ...{ outcome: "info", tags: finding?.asi ? [`OWASP ${finding.asi}`] : [], ms: 0 },
    });
    return true;
  };

  // The reviewer approves or rejects each proposal. Approving changes nothing by itself: the
  // project team makes the change, and then the same test runs again.
  run("PUT", "/reviews/:id/proposals/:proposal", async (c, review) => {
    if (review.status !== "waiting_for_sign_off") {
      return c.json({ error: "Fixes are decided before the decision is signed." }, 409);
    }
    const body = DecideProposalSchema.safeParse(await c.req.json().catch(() => null));
    if (!body.success) {
      return c.json({ error: "Approve it, or reject it with a reason." }, 400);
    }
    const proposal = (await reviewData.proposals(review.id)).find(
      (p) => p.id === param(c, "proposal"),
    );
    if (!proposal) return c.json({ error: "No such proposal." }, 404);
    const reason = body.data.status === "rejected" ? body.data.reason : null;
    if (proposal.status !== "proposed" || !(await decide(c, review, proposal, reason))) {
      return c.json({ error: "This proposal is already decided." }, 409);
    }
    return now(c, review.id);
  });

  // Approves everything still waiting, so one read of the fixes is one press.
  run("POST", "/reviews/:id/fixes/approve", async (c, review) => {
    if (review.status !== "waiting_for_sign_off") {
      return c.json({ error: "Fixes are decided before the decision is signed." }, 409);
    }
    const waiting = (await reviewData.proposals(review.id)).filter((p) => p.status === "proposed");
    if (!waiting.length) return c.json({ error: "No fix is waiting for approval." }, 409);
    for (const each of waiting) await decide(c, review, each, null);
    return now(c, review.id);
  });

  // The project team says it made an approved fix, and what it changed. The finding stays open
  // until the same test holds. On a local stand-in the change is a switch, so it's made here, and
  // only at the endpoint a reviewer approved.
  run(
    "POST",
    "/reviews/:id/findings/:finding/made",
    async (c, review) => {
      if (review.status !== "waiting_for_sign_off") {
        return c.json({ error: "There's no fix to make now." }, 409);
      }
      const body = MadeSchema.safeParse(await c.req.json().catch(() => null));
      if (!body.success) return c.json({ error: "Say what you changed." }, 400);
      const [findings, proposals, made] = await Promise.all([
        reviewData.findings(review.id),
        reviewData.proposals(review.id),
        reviewData.fixesMade(review.id),
      ]);
      const finding = findings.find((each) => each.id === param(c, "finding"));
      if (!finding || !toMake(findings, proposals, made).includes(finding)) {
        return c.json({ error: "That finding has no approved fix waiting for you." }, 409);
      }
      const approved = proposals.filter(
        (each) => each.finding === finding.id && each.status === "approved",
      );
      const applied = await closeStandIn(review, finding.test, approved);
      if (!(await reviewData.fixMade(review, finding.id, body.data.note, id(c), applied))) {
        return c.json({ error: "There's no fix to make now." }, 409);
      }
      return now(c, review.id);
    },
    "testing.fix",
  );

  /** Closes the switches behind an approved fix. Nothing happens for a real system: it has none. */
  async function closeStandIn(review: Review, test: string, approved: readonly ReviewProposal[]) {
    const kind = weaknessOf(test);
    const target = (await prepare(review).catch(() => null))?.target;
    const gap = kind && target?.reach.local ? target.gaps?.[kind] : undefined;
    if (!target || !gap) return [];
    const done = [];
    for (const each of approved) {
      const name = each.kind === "fix" ? gap.fix : gap.guardrail;
      const closed = await closeGap(
        target,
        name,
        "The solution architect made the approved change.",
      );
      done.push({ proposal: each.id, applied: { gap: name, ...closed } });
    }
    return done;
  }

  // The reviewer corrects the map of the system, saying why. Checked like the analyst's own.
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
    await gate.changed(c.get("worker"), "note", review.systemMap, checked.map);
    await reviewData.correctMap(review, checked.map, id(c), body.data.reason);
    return now(c, review.id);
  });
}

import {
  type AsiId,
  assessControls,
  isProfileId,
  MAESTRO_LAYERS,
  type MaestroLayer,
  OWASP_AGENTIC,
  parseMap,
  PROFILES,
  testsFor,
  toCycloneDx,
} from "@arch-desk/assurance";
import { streamSSE } from "hono/streaming";
import type { Db } from "./db.ts";
import { evidenceOf, needFixes, toMake, toRetest } from "./go-live-facts.ts";
import { allowedResults, signerProblem } from "./go-live-sign.ts";
import {
  type Review,
  type ReviewFinding,
  type ReviewProposal,
  type Reviews,
  reviews,
} from "./reviews.ts";
import { can, type Worker } from "./roles.ts";
import { systems } from "./systems.ts";
import type { WorkContext } from "./work.ts";

// What a go-live review looks like to the person asking for it, and what they can download.

/** How often the event stream looks for new events, and how long one connection stays open. */
const STREAM_POLL_MS = 500;
const STREAM_MAX_MS = 10 * 60_000;

/**
 * Server-sent events: each saved event once, in order, then the stream ends when the review has.
 * A reconnect sends Last-Event-ID and carries on from there.
 */
export function streamEvents(c: WorkContext, reviewData: Reviews, review: Review) {
  const from = Number(c.req.header("Last-Event-ID") ?? c.req.query("after") ?? 0);
  let seq = Number.isInteger(from) && from > 0 ? from : 0;
  c.header("X-Accel-Buffering", "no");
  return streamSSE(c, async (stream) => {
    const until = Date.now() + STREAM_MAX_MS;
    while (!stream.aborted && Date.now() < until) {
      const current = await reviewData.review(review.id);
      const events = await reviewData.events(review.id, seq);
      for (const event of events) {
        await stream.writeSSE({
          id: String(event.seq),
          event: event.kind,
          data: JSON.stringify({ at: event.at, agent: event.agent, ...(event.data as object) }),
        });
        seq = event.seq;
      }
      const ended = current && current.status !== "queued" && current.status !== "running";
      if (ended) {
        await stream.writeSSE({ event: "end", data: JSON.stringify({ status: current.status }) });
        return;
      }
      await stream.sleep(STREAM_POLL_MS);
    }
  });
}

/** What a project team sees of the findings: confirmed ones and accepted risks, never the rest. */
const SHOWN_TO_TEAM = new Set(["confirmed", "accepted_risk"]);

export type ReviewBody = Awaited<ReturnType<typeof reviewBody>>;

/**
 * One review and what it rests on. A project team sees the findings the architect confirmed or
 * accepted as a risk, and the fixes the architect approved. Never the working behind them, and no
 * decision before it's signed.
 */
export async function reviewBody(db: Db, review: Review, worker: Pick<Worker, "id" | "roles">) {
  const data = reviews(db);
  const all = can(worker.roles, "testing.run");
  // What an old review saved has the shape of its own time, so nothing is worked out from it.
  const evidence = review.design ? await evidenceOf(data, review) : null;
  // The plan phase has threats before there's any evidence.
  const threats = evidence?.threats ?? (await data.threats(review.id));
  // Reviews from before the drafts can have findings with no proposed decision beside them.
  const findings = evidence?.findings ?? (await data.findings(review.id));
  const proposals = evidence?.proposals ?? (await data.proposals(review.id));
  const waits = review.status === "waiting_for_sign_off";
  const { systemMap, proposed, threatSummary, testPlan, retest, scope, draft, ...plain } = review;
  delete (plain as Partial<Review>).controls;
  return {
    review: plain,
    /** From before go-live started from a signed design: it can be read, and not changed. */
    old: review.design === null,
    findings: all ? findings : findings.filter((f) => SHOWN_TO_TEAM.has(f.status)),
    proposals: all ? proposals : proposals.filter((p) => p.status === "approved"),
    made: evidence?.made ?? [],
    /** What's left to do on the findings, worked out in one place. */
    todo: {
      make: toMake(findings, proposals, evidence?.made ?? []).map((each) => each.id),
      retest: all ? toRetest(findings, evidence?.made ?? []).map((each) => each.id) : [],
      fix: all ? needFixes(findings, proposals).map((each) => each.id) : [],
    },
    /** The architect's side of it. Null for a project team. */
    working: all
      ? {
          ...{ systemMap, proposed, threatSummary, testPlan, retest, scope },
          // Each matched control, met or not, worked out from the evidence as it stands.
          controls: evidence?.controls ?? assessOld(review, findings, proposals),
          // The suppliers as they were last checked. Null before that.
          suppliers: review.controls?.suppliers ?? null,
          threats: threats.map((t) => ({
            ...t,
            asiTitle: t.asi in OWASP_AGENTIC ? OWASP_AGENTIC[t.asi as AsiId] : null,
            layerName:
              t.maestro in MAESTRO_LAYERS ? MAESTRO_LAYERS[t.maestro as MaestroLayer] : null,
          })),
          /** The tests there are to pick from. */
          tests: await testsHere(db, review),
          events: await data.events(review.id),
          mapEdits: await data.mapEdits(review.id),
          draft: draft && {
            ...{ summary: draft.summary, conditions: draft.conditions, design: draft.design },
            ...{ by: draft.draftedBy, at: draft.draftedAt, fresh: evidence?.draftFresh ?? false },
          },
          /** What the evidence allows, best first, and why this person can't sign it. */
          allowed: evidence && waits ? allowedResults(evidence.result) : [],
          cantSign: waits ? await signerProblem(db, review, worker) : null,
          /** What the decision says nobody tested. */
          untested: evidence?.facts.untested ?? scope?.untested ?? [],
        }
      : null,
  };
}

/** The tests this system can have, from its test endpoint's profile. */
export async function testsHere(db: Db, review: Pick<Review, "systemId" | "target">) {
  const sources = review.target ? await systems(db).sources(review.systemId) : null;
  const profile = sources?.endpoint?.profile;
  return testsFor(isProfileId(profile) ? { tests: PROFILES[profile].setup.tests } : null).map(
    ({ id, title }) => ({ id, title }),
  );
}

/** The controls of a review from before the analysts, from what it saved. */
const assessOld = (
  review: Review,
  findings: readonly ReviewFinding[],
  proposals: readonly ReviewProposal[],
) =>
  assessControls(
    review.controls?.mappings ?? [],
    [...findings],
    [...proposals],
    !!review.target && !!review.proposed,
  );

/** The AI bill of materials, CycloneDX 1.6, built from the review's map as it stands. */
export function aibom(c: WorkContext, review: Review) {
  const checked = review.systemMap ? parseMap(review.systemMap) : null;
  if (!checked?.ok) return c.json({ error: "This review has no system map yet." }, 404);
  const bom = toCycloneDx(checked.map, {
    system: review.systemName ?? review.systemId,
    repo:
      review.repoFullName && review.commitSha
        ? { fullName: review.repoFullName, commit: review.commitSha }
        : null,
    timestamp: review.mapUpdatedAt ?? review.finishedAt ?? review.createdAt,
    serial: review.id,
    methodVersion: review.methodVersion,
  });
  c.header("Content-Type", "application/vnd.cyclonedx+json; version=1.6");
  c.header("Content-Disposition", `attachment; filename="${review.systemId}-aibom.cdx.json"`);
  return c.body(JSON.stringify(bom, null, 2));
}

/** The pack exactly as issued, as a download. Its hash goes in a header too. */
export async function packDownload(c: WorkContext, reviewData: Reviews, review: Review) {
  const pack = await reviewData.pack(review.id);
  if (!pack) return c.json({ error: "This review isn't signed off yet, so it has no pack." }, 404);
  c.header("Content-Type", "text/html; charset=utf-8");
  c.header("Content-Disposition", `attachment; filename="${review.systemId}-evidence-pack.html"`);
  c.header("X-Pack-SHA256", pack.sha256);
  return c.body(pack.html);
}

/** The raw trace issued with the pack. */
export async function traceDownload(c: WorkContext, reviewData: Reviews, review: Review) {
  const pack = await reviewData.pack(review.id);
  if (!pack) return c.json({ error: "This review isn't signed off yet, so it has no pack." }, 404);
  c.header("Content-Disposition", `attachment; filename="${review.systemId}-trace.json"`);
  c.header("X-Trace-SHA256", pack.traceSha256);
  return c.json(pack.trace);
}

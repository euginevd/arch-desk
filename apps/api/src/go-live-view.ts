import {
  type AsiId,
  assessControls,
  type ControlMapping,
  MAESTRO_LAYERS,
  type MaestroLayer,
  OWASP_AGENTIC,
  parseMap,
  toCycloneDx,
} from "@arch-desk/assurance";
import { streamSSE } from "hono/streaming";
import type { Review, ReviewFinding, Reviews } from "./reviews.ts";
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

/** A saved finding as the control assessment takes it. */
export const controlFinding = (f: ReviewFinding) => ({
  id: f.id,
  test: f.test,
  title: f.title,
  status: f.status,
  owner: f.owner,
  expiresOn: f.expiresOn,
  retest: f.retest,
});

/** What a project team sees of the findings: confirmed ones and accepted risks, never the rest. */
const SHOWN_TO_TEAM = new Set(["confirmed", "accepted_risk"]);

/**
 * The review with its events, the corrections to its map, its threats and its findings. The
 * project team sees only the findings the architect confirmed or accepted as a risk.
 */
export async function reviewBody(reviewData: Reviews, review: Review, all = true) {
  const findings = await reviewData.findings(review.id);
  const proposals = await reviewData.proposals(review.id);
  const mapping = (review.controls as { mappings?: ControlMapping[] } | null)?.mappings ?? [];
  const controls = assessControls(
    mapping,
    findings.map(controlFinding),
    proposals,
    review.target !== null && review.proposed !== null,
  );
  return {
    // Each mapped control, met or not, worked out from the evidence as it stands.
    controls,
    // A project team sees only what the architect approved: it goes to them as an action.
    proposals: all ? proposals : proposals.filter((p) => p.status === "approved"),
    findings: all ? findings : findings.filter((f) => SHOWN_TO_TEAM.has(f.status)),
    review,
    events: await reviewData.events(review.id),
    mapEdits: await reviewData.mapEdits(review.id),
    threats: (await reviewData.threats(review.id)).map((t) => ({
      ...t,
      asiTitle: t.asi in OWASP_AGENTIC ? OWASP_AGENTIC[t.asi as AsiId] : null,
      layerName: t.maestro in MAESTRO_LAYERS ? MAESTRO_LAYERS[t.maestro as MaestroLayer] : null,
    })),
  };
}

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

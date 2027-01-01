import type { Db } from "./db.ts";
import { hasFeature } from "./features.ts";
import { reviewerOf } from "./handovers.ts";

// Emails about a design or a request: when it's someone's turn, or something was said or decided. What happens
// saves the email in the same transaction, so there's never one about something that didn't happen.
// The server sends them (send-emails.ts). Each has the design's name, what happened and a link. The
// design's own words, its findings and what people wrote stay in arch-desk.

export type EmailKind =
  | "to-decide"
  | "handed-over"
  | "changes"
  | "decided"
  | "message"
  | "condition-due"
  | "exception-due"
  | "request-sent"
  | "request-message"
  | "request-decided"
  | "request-joined"
  | "request-withdrawn"
  | "case-ready"
  | "design-ready"
  | "case-sent"
  | "case-returned"
  | "case-signed"
  | "project-ready"
  | "build-ready"
  | "build-changed"
  | "build-answered"
  | "results-ready"
  | "went-live"
  | "benefits-due";

export interface EmailDetail {
  /** Who did it, by id. */
  by?: string;
  result?: "approve" | "approve-with-conditions" | "reject";
  /** The sponsor's answer on a request. */
  answer?: "go-ahead" | "use-existing" | "not-now";
  /** The day a condition is due, or an exception ends. */
  dueOn?: string;
  /** It was switched off, not put live. */
  off?: boolean;
}

/** One email about messages on a design in this long, however many are written. */
const QUIET_MINUTES = 60;

interface About {
  orgId: string;
  /** What it's about: one or the other. */
  designId?: string;
  requestId?: string;
  kind: EmailKind;
  detail?: EmailDetail;
  /** Tells each person only once, ever. */
  once?: string;
}

/** Saves one for each person. Whoever did it isn't told about it. */
async function queue(tx: Db, about: About, to: readonly string[]): Promise<void> {
  const { orgId, designId = null, requestId = null, kind, detail = {}, once } = about;
  const people = [...new Set(to)].filter((id) => id !== detail.by);
  if (!people.length || !(await hasFeature(tx, orgId, "emails"))) return;
  await tx.query(
    `INSERT INTO emails (org_id, person_id, design_id, request_id, kind, detail, once)
     SELECT $1, p.id, $2, $8, $3, $4::jsonb, $5 || '/' || p.id
       FROM people p WHERE p.id = ANY($6::text[]) AND p.emails
        AND ($3 <> 'message' OR NOT EXISTS (
              SELECT 1 FROM emails e WHERE e.person_id = p.id AND e.design_id = $2
                 AND e.kind = 'message' AND e.made_at > now() - make_interval(mins => $7)))
     ON CONFLICT (once) DO NOTHING`,
    [
      ...[orgId, designId, kind, JSON.stringify(detail), once ?? null, people, QUIET_MINUTES],
      requestId,
    ],
  );
}

/**
 * The reviewer who has the design. When nobody does, it's the lead reviewers, or every reviewer in an
 * organisation without one. Nobody is asked about a design they submitted.
 */
async function reviewers(db: Db, orgId: string, designId: string): Promise<string[]> {
  const { rows: sent } = await db.query<{ id: string }>(
    "SELECT DISTINCT submitted_by AS id FROM design_versions WHERE design_id = $1",
    [designId],
  );
  const own = sent.map((each) => each.id);
  const has = await reviewerOf(db, orgId, designId);
  if (has && !own.includes(has.id)) return [has.id];
  const { rows } = await db.query<{ id: string; lead: boolean }>(
    `SELECT person_id AS id, bool_or(role = 'lead_reviewer') AS lead FROM person_roles
      WHERE org_id = $1 AND role IN ('named_architect', 'lead_reviewer')
        AND NOT person_id = ANY($2::text[])
      GROUP BY person_id`,
    [orgId, own],
  );
  const leads = rows.filter((each) => each.lead);
  return (leads.length ? leads : rows).map((each) => each.id);
}

/** Whoever submitted the latest version, or the whole team once they've left it. */
async function requesters(db: Db, orgId: string, designId: string): Promise<string[]> {
  const { rows } = await db.query<{ id: string; sent: boolean }>(
    `SELECT m.person_id AS id, m.person_id = (
              SELECT v.submitted_by FROM design_versions v
               WHERE v.design_id = d.id ORDER BY v.version DESC LIMIT 1) AS sent
       FROM designs d JOIN project_team_members m ON m.team_id = d.team_id
       JOIN person_roles r ON r.person_id = m.person_id AND r.org_id = d.org_id
                          AND r.role = 'project_team'
      WHERE d.org_id = $1 AND d.id = $2`,
    [orgId, designId],
  );
  const sender = rows.filter((each) => each.sent);
  return (sender.length ? sender : rows).map((each) => each.id);
}

export function emails(tx: Db) {
  const request = (
    orgId: string,
    requestId: string,
    kind: EmailKind,
    to: readonly string[],
    detail: EmailDetail,
    once?: string,
  ) => queue(tx, { orgId, requestId, kind, detail, once }, to);
  return {
    requestSent: (orgId: string, id: string, sponsor: string, by: string) =>
      request(orgId, id, "request-sent", [sponsor], { by }),
    /** Each one is told, because the other side is waiting on it. */
    requestMessage: (orgId: string, id: string, to: string, by: string) =>
      request(orgId, id, "request-message", [to], { by }),
    requestDecided: (
      orgId: string,
      id: string,
      to: readonly string[],
      answer: NonNullable<EmailDetail["answer"]>,
      by: string,
    ) => request(orgId, id, "request-decided", to, { by, answer }),
    requestJoined: (orgId: string, id: string, author: string, by: string) =>
      request(orgId, id, "request-joined", [author], { by }),
    requestWithdrawn: (orgId: string, id: string, to: readonly string[], by: string) =>
      request(orgId, id, "request-withdrawn", to, { by }),
    /** Its sponsor backed it, so someone can write the business case. */
    caseReady: (orgId: string, id: string, analysts: readonly string[], by: string) =>
      request(orgId, id, "case-ready", analysts, { by }),
    caseSent: (orgId: string, id: string, sponsor: string, by: string) =>
      request(orgId, id, "case-sent", [sponsor], { by }),
    caseReturned: (orgId: string, id: string, writer: string, by: string) =>
      request(orgId, id, "case-returned", [writer], { by }),
    caseSigned: (orgId: string, id: string, to: readonly string[], by: string) =>
      request(orgId, id, "case-signed", to, { by }),
    /** The money is approved, so a solution architect can pick it up. */
    designReady: (orgId: string, id: string, architects: readonly string[], by: string) =>
      request(orgId, id, "design-ready", architects, { by }),
    /** The money is approved, so a project manager can get it ready. */
    projectReady: (orgId: string, id: string, managers: readonly string[], by: string) =>
      request(orgId, id, "project-ready", managers, { by }),
    /** The design is signed, so a delivery lead can build it. */
    buildReady: (orgId: string, id: string, leads: readonly string[], by: string) =>
      request(orgId, id, "build-ready", leads, { by }),
    buildChanged: (orgId: string, id: string, to: readonly string[], by: string) =>
      request(orgId, id, "build-changed", to.filter(Boolean), { by }),
    buildAnswered: (orgId: string, id: string, lead: string, by: string) =>
      request(orgId, id, "build-answered", [lead], { by }),
    /** Everything is shown and confirmed, so the sponsor accepts the results. */
    resultsReady: (
      orgId: string,
      id: string,
      sponsor: string,
      { by, round }: { by: string; round: number },
    ) =>
      request(
        orgId,
        id,
        "results-ready",
        [sponsor],
        { by },
        `results-ready/${id}/${String(round)}`,
      ),
    wentLive: (orgId: string, id: string, to: readonly string[], by: string, off: boolean) =>
      request(orgId, id, "went-live", to, { by, ...(off && { off }) }),
    benefitsDue: (orgId: string, id: string, sponsor: string) =>
      request(orgId, id, "benefits-due", [sponsor], {}, `benefits-due/${id}`),
    /** An exception is about to run out. `to` is whoever looks after them, and its owner. */
    exceptionDue: (
      orgId: string,
      designId: string,
      exception: { id: string; endsOn: string },
      to: readonly string[],
    ) =>
      queue(
        tx,
        {
          ...{ orgId, designId, kind: "exception-due" as const },
          ...{ detail: { dueOn: exception.endsOn }, once: `exception-due/${exception.id}` },
        },
        to,
      ),
    /** The AI reviewers have finished, so a person decides. */
    toDecide: async (orgId: string, designId: string, decision: string) => {
      const about: About = { orgId, designId, kind: "to-decide", once: `to-decide/${decision}` };
      await queue(tx, about, await reviewers(tx, orgId, designId));
    },
    handedOver: (orgId: string, designId: string, to: string, by: string) =>
      queue(tx, { orgId, designId, kind: "handed-over", detail: { by } }, [to]),
    changes: async (orgId: string, designId: string, by: string) => {
      const about: About = { orgId, designId, kind: "changes", detail: { by } };
      await queue(tx, about, await requesters(tx, orgId, designId));
    },
    decided: async (
      orgId: string,
      designId: string,
      result: NonNullable<EmailDetail["result"]>,
      by: string,
    ) => {
      const about: About = { orgId, designId, kind: "decided", detail: { by, result } };
      await queue(tx, about, await requesters(tx, orgId, designId));
    },
    /** A message or a comment, for whoever is on the other side of the design. */
    message: async (orgId: string, designId: string, from: "team" | "architect", by: string) => {
      const others = from === "team" ? reviewers : requesters;
      const about: About = { orgId, designId, kind: "message", detail: { by } };
      await queue(tx, about, await others(tx, orgId, designId));
    },
    /** `owner` answers for the condition. Without one, it's whoever submitted the design. */
    conditionDue: async (
      orgId: string,
      designId: string,
      condition: { decision: string; n: number; dueOn: string; owner: string | null },
    ) => {
      const { decision, n, dueOn, owner } = condition;
      const once = `condition-due/${decision}/${String(n)}`;
      await queue(
        tx,
        { orgId, designId, kind: "condition-due", detail: { dueOn }, once },
        owner ? [owner] : await requesters(tx, orgId, designId),
      );
    },
  };
}

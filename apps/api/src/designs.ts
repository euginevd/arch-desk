import { createHash } from "node:crypto";
import { type HandedOver, resultFor } from "@arch-desk/architecture";
import { quoteIsIn, type Steering } from "@arch-desk/checks";
import {
  type Brief,
  type DecisionRecord,
  type DesignResult,
  DecisionRecordSchema,
  type Design,
  type Exception,
  ExceptionSchema,
  type Finding,
  FindingSchema,
  type NewFinding,
  type Part,
  type RulesVersion,
  type Task,
} from "@arch-desk/schemas";
import { z } from "zod";
import { agentName, type Place, placeOf, statusOf } from "./board.ts";
import type { Db } from "./db.ts";
import { rules } from "./rules.ts";
import { secret, secretJson } from "./vault.ts";
import { brandOf } from "./brand.ts";
import { drawnIn } from "./drawn.ts";
import { buildDesignPack, type EarlierVersion } from "./design-pack.ts";
import { enqueue, latest, resume } from "./jobs.ts";
import { threatModels } from "./threat-models.ts";
import { TODAY, today } from "./today.ts";
import {
  type Origin,
  ORIGIN_OF_RECORD,
  ORIGIN_OF_REVIEW,
  type OriginRow,
  toOrigin,
} from "./origin.ts";

// Designs, their reviews, the findings, and what a named architect decides. The database keeps
// decided records as they were (016_designs.sql). This file gives the plain reasons.

/** The job that reviews one version of a design. Its ref is the review's id. */
export const DESIGN_REVIEW = "design-review";

/** Why something can't be done, in words for the person. */
export class DesignRefused extends Error {
  readonly reason:
    | "missing"
    | "own-design"
    | "high-open"
    | "gap"
    | "decided"
    | "not-ready"
    | "wrong"
    /** Someone else changed it first. */
    | "changed"
    /** No engine with a model is running. */
    | "no-engine"
    /** A limit was reached. */
    | "too-many";
  constructor(reason: DesignRefused["reason"], message: string) {
    super(message);
    this.reason = reason;
  }
}

export interface Submission {
  source: Design["source"];
  stage: Design["stage"];
  parts: Partial<Design["parts"]>;
  missing: Part[];
  text: string;
  files: { name: string; sha256: string; bytes: number }[];
  byId: string;
  /** Words in it that seem meant for the AI reading it. */
  steering?: Steering[];
  /** The draft it came from, which goes as this is saved. */
  draftId?: string;
}

export type ReviewStatus =
  "queued" | "running" | "stopped" | "drafted" | "sent-back" | "signed" | "rejected";

/** Whether a signed record came with conditions. It's sealed in the database, so SQL can't look. */
const hasConditions = (issued: string | null) =>
  issued !== null &&
  (JSON.parse(issued) as { result?: string }).result === "approve-with-conditions";

/** What an architect handed over, as the review keeps it. */
export interface Handed extends HandedOver {
  /** How many findings it had. The findings themselves go once the draft replaces them. */
  found: number;
}

/** One design as its card and its row show it. */
export interface DesignSummary extends Place {
  id: string;
  name: string;
  /** `architect` is the named architect who looks after the team, when there is one. */
  team: { id: string; name: string; architect: string | null };
  aiSystem: boolean;
  traceId: string;
  version: number;
  submittedBy: { id: string; name: string };
  submittedAt: string;
  missing: Part[];
  /** The review of the latest version, or null when intake sent it back or no rules are in use. */
  review: { id: string; status: ReviewStatus } | null;
  /** The latest version's record, once there's a draft. */
  decision: { id: string; status: DecisionRecord["status"] } | null;
  /** Set when the latest version's review was made in a coding agent, not here. */
  origin: Origin | null;
  /** While the review runs, this counts what the architects have found so far. */
  openFindings: number;
  /** Open ones the project team hasn't said it fixed, while the decision is a draft. */
  toAnswer: number;
  /** How many of the open ones are high or medium, once there's a draft. */
  serious: { high: number; medium: number };
  /** How many are accepted until a date. They aren't open, and they aren't fixed. */
  accepted: number;
  /**
   * The AI reviewers with an open finding on it, by agent name, with any that's at work on it or
   * failed.
   */
  reviewers: string[];
  /** The last time anything happened to it: a version, a step of its review, a message, a decision. */
  updatedAt: string;
}

export interface DesignVersion {
  design: { id: string; name: string; aiSystem: boolean; orgId: string; traceId: string };
  version: number;
  stage: Design["stage"];
  source: Design["source"];
  parts: Partial<Design["parts"]>;
  missing: Part[];
  text: string;
  /** When the text went, once it was older than the organisation keeps designs (retention.ts). */
  textDeletedAt: string | null;
  sha256: string;
  submittedBy: { id: string; name: string };
  submittedAt: string;
}

export interface DesignReview {
  id: string;
  orgId: string;
  designId: string;
  version: number;
  rules: RulesVersion;
  status: ReviewStatus;
  briefs: Brief[];
  tasks: Task[];
  gaps: string[];
  answers: Handed[];
  createdAt: string;
  updatedAt: string;
}

/** What an agent drafts. The rest of the record comes from the database. */
export type Draft = Pick<
  DecisionRecord,
  "draftedBy" | "draftedAt" | "conditions" | "summary" | "openPoints" | "result" | "tradeOffs"
> & {
  agents: string[];
  models: string[];
  /** The list of systems the enterprise reviewer was given, if it had one. */
  systems?: DecisionRecord["versions"]["systems"];
};

/** An exception, with where it stands today. */
export interface ExceptionView extends Exception {
  designName: string;
  team: { id: string; name: string };
  decisionId: string;
  level: Finding["level"];
  /**
   * "ending" is within 30 days, and "ended" is past its date with nothing decided since. "closed"
   * means a newer decision took the place of the one it belongs to, the design was sent back or
   * rejected, or a named architect closed it because the gap is gone.
   */
  state: "current" | "ending" | "ended" | "closed";
  /** Below zero once it has ended. */
  daysLeft: number;
  /** Who asked the project team for the fix, and when. */
  fixAsked: { by: string; at: string; note: string | null } | null;
  /** Who answers for the risk. It's never who approved the exception. */
  riskOwner: { id: string; name: string } | null;
  closed: { by: string; at: string; reason: string } | null;
}

/** Which decisions to list. Each one left out matches everything. */
export interface DecisionFilter {
  statuses?: readonly DecisionRecord["status"][];
  /** A design's id. */
  system?: string;
  /** The project team's id. */
  projectTeam?: string;
  /** A person's id. */
  signedBy?: string;
  /** What was decided. A draft has no outcome yet. */
  outcome?: DesignResult;
  /** Words in the design's name, or an id. */
  words?: string;
  /** An agent that worked on it, at one version, such as security-architect@1.1.0. */
  agent?: string;
  /** The first and last day it was decided, where records are signed. */
  from?: string;
  to?: string;
}

/** What was decided, or null while it's a draft. The draft's own result is only a suggestion. */
const outcomeOf = ({ record, sentBack }: Decision): DesignResult | null =>
  sentBack ? "send-back" : record.signature ? record.result : null;

/** A change to a draft. The findings, the levels and the versions can't be edited. */
export interface DraftEdit {
  /** The revision the person was looking at. */
  revision: number;
  summary?: string;
  conditions?: DecisionRecord["conditions"];
  /** The words of each open point, in the order the draft shows them. */
  openPoints?: string[];
  tradeOffs?: DecisionRecord["tradeOffs"];
}

/** What a reviewer thinks a draft should come to. Only a named architect decides. */
export interface Recommendation {
  personId: string;
  by: string;
  result: DesignResult;
  note: string;
  at: string;
}

/** Something that was done to a design, from the audit log. */
export interface AuditEntry {
  at: string;
  by: string | null;
  action: string;
  detail: Record<string, unknown>;
}

/** Someone's change to a draft, with the words that were there before. */
export interface EditEntry {
  revision: number;
  by: string;
  at: string;
  before: Partial<Draft>;
}

/** A record with what the app knows about it that isn't part of the record itself. */
export interface Decision {
  record: DecisionRecord;
  reviewId: string | null;
  /** Goes up with every change to a draft. An edit or a signature names the one it saw. */
  revision: number;
  team: string;
  /** The issued record's fingerprint, once it's signed. */
  sha256: string | null;
  /** Who sent it back, and why. */
  sentBack: { by: string; at: string; reasons: string } | null;
  /** Set when the review was made in a coding agent, not here. */
  origin: Origin | null;
}

/** Said wherever someone needs a design's words after they've gone. */
export const TEXT_GONE =
  "This version's text was deleted, because it's older than your organisation keeps designs.";

export const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");
const iso = (value: Date | string) => new Date(value).toISOString();

const VERSION = `
  SELECT v.*, d.name, d.ai_system, d.trace_id, p.name AS by_name
    FROM design_versions v
    JOIN designs d ON d.id = v.design_id
    JOIN people p ON p.id = v.submitted_by`;

interface VersionRow {
  design_id: string;
  version: number;
  org_id: string;
  name: string;
  ai_system: boolean;
  trace_id: string;
  stage: Design["stage"];
  source: Design["source"];
  parts: Partial<Design["parts"]>;
  missing: Part[];
  body: string;
  sha256: string;
  text_deleted_at: Date | null;
  submitted_by: string;
  by_name: string;
  submitted_at: Date;
}

const toVersion = (row: VersionRow): DesignVersion => ({
  design: {
    id: row.design_id,
    name: row.name,
    aiSystem: row.ai_system,
    orgId: row.org_id,
    traceId: row.trace_id,
  },
  version: row.version,
  stage: row.stage,
  source: row.source,
  parts: row.parts,
  missing: row.missing,
  text: row.body,
  textDeletedAt: row.text_deleted_at && iso(row.text_deleted_at),
  sha256: row.sha256,
  submittedBy: { id: row.submitted_by, name: row.by_name },
  submittedAt: iso(row.submitted_at),
});

interface ReviewRow {
  id: string;
  org_id: string;
  design_id: string;
  design_version: number;
  rules: RulesVersion;
  status: ReviewStatus;
  briefs: Brief[];
  tasks: Task[];
  gaps: string[];
  answers: Handed[];
  created_at: Date;
  updated_at: Date;
}

const toReview = (row: ReviewRow): DesignReview => ({
  id: row.id,
  orgId: row.org_id,
  designId: row.design_id,
  version: row.design_version,
  rules: row.rules,
  status: row.status,
  briefs: row.briefs,
  tasks: row.tasks,
  gaps: row.gaps,
  answers: row.answers,
  createdAt: iso(row.created_at),
  updatedAt: iso(row.updated_at),
});

interface RecordRow {
  id: string;
  org_id: string;
  design_id: string;
  review_id: string | null;
  status: DecisionRecord["status"];
  body: Draft;
  revision: number;
  issued: string | null;
  sha256: string | null;
  decided_by: string | null;
  decided_name: string | null;
  decided_at: Date | null;
  reasons: string | null;
  replaces: string | null;
  replaced_by: string | null;
  team: string;
  origin: OriginRow | null;
}

/** Why a draft can't be signed whatever anyone decides, or null. */
export function whyNotSigned(
  record: DecisionRecord,
  gaps: readonly string[],
  /** The exceptions behind its accepted findings. */
  exceptions: readonly Pick<ExceptionView, "id" | "findingId" | "level" | "state">[],
): { reason: "gap" | "high-open"; message: string } | null {
  if (gaps.length || record.openPoints.some((point) => point.kind === "gap")) {
    return { reason: "gap", message: "This review has a gap, so it can't be signed." };
  }
  const high = record.findings.filter((f) => f.level === "high" && f.status === "open");
  if (!high.length) {
    const over = exceptions.find((each) => each.level === "high" && each.state === "ended");
    return over
      ? {
          reason: "high-open",
          message: `${over.id} has ended, so ${over.findingId} isn't accepted any more. Extend it, or send the design back.`,
        }
      : null;
  }
  const [are, fixed] = high.length > 1 ? ["are", "They're"] : ["is", "It's"];
  return {
    reason: "high-open",
    message: `${high.map((f) => f.id).join(", ")} ${are} high and still open. ${fixed} fixed in a new version, or accepted until a date, before anyone signs.`,
  };
}

/** Ending within this many days counts as about to end. */
export const ENDING_DAYS = 30;

const RECORD = `
  SELECT r.*, p.name AS decided_name, t.name AS team, ${ORIGIN_OF_RECORD}
    FROM decision_records r
    JOIN designs d ON d.id = r.design_id
    JOIN project_teams t ON t.id = d.team_id
    LEFT JOIN people p ON p.id = r.decided_by
   WHERE r.kind = 'design'`;

/** Whether one of a decision's agents, at one version, is the one a parameter names. */
export const workedOnBy = (parameter: string) =>
  `EXISTS (SELECT 1 FROM decision_agents a WHERE a.decision_id = r.id AND a.ref = ${parameter})`;

export function designs(db: Db) {
  const audit = (tx: Db, byId: string, orgId: string, action: string, detail: object) =>
    tx.query(
      "INSERT INTO audit_log (actor_id, org_id, action, detail) VALUES ($1, $2, $3, $4::jsonb)",
      [byId, orgId, action, JSON.stringify(detail)],
    );

  async function addVersion(
    tx: Db,
    orgId: string,
    designId: string,
    version: number,
    s: Submission,
  ) {
    await tx.query(
      `INSERT INTO design_versions
         (design_id, version, org_id, stage, source, parts, missing, body, sha256, submitted_by, steering)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7::jsonb, $8, $9, $10, $11::jsonb)`,
      [
        designId,
        version,
        orgId,
        s.stage,
        JSON.stringify(s.source),
        secretJson(s.parts),
        JSON.stringify(s.missing),
        secret(s.text),
        sha256(s.text),
        s.byId,
        secretJson(s.steering ?? []),
      ],
    );
    if (s.draftId) {
      // Only once: a second press finds it gone, and nothing is saved twice.
      const { rows } = await tx.query("DELETE FROM solution_drafts WHERE id = $1 RETURNING id", [
        s.draftId,
      ]);
      if (!rows.length) throw new DesignRefused("missing", "That draft has been sent already.");
    }
    for (const file of s.files) {
      await tx.query(
        "INSERT INTO design_files (design_id, version, name, sha256, bytes) VALUES ($1, $2, $3, $4, $5)",
        [designId, version, file.name, file.sha256, file.bytes],
      );
    }
    // The log holds ids, never the design's words.
    await audit(tx, s.byId, orgId, "design.submit", {
      design: designId,
      version,
      missing: s.missing,
    });
    if (s.source.kind === "document" && s.source.confirmed) {
      await audit(tx, s.byId, orgId, "design.confirm", {
        design: designId,
        version,
        sha256: sha256(s.text),
      });
    }
  }

  async function findings(from: Db, reviewId: string): Promise<Finding[]> {
    const { rows } = await from.query<{ body: unknown }>(
      "SELECT body FROM design_findings WHERE review_id = $1 ORDER BY id",
      [reviewId],
    );
    return z.array(FindingSchema).parse(rows.map((row) => row.body));
  }

  const saveFinding = (tx: Db, reviewId: string, finding: Finding) =>
    tx.query(
      `INSERT INTO design_findings (review_id, id, rule, level, status, body)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb)
       ON CONFLICT (review_id, id) DO UPDATE
         SET rule = EXCLUDED.rule, level = EXCLUDED.level, status = EXCLUDED.status,
             body = EXCLUDED.body`,
      [
        reviewId,
        finding.id,
        finding.rule,
        finding.level,
        finding.status,
        // Which agents raised it stays readable, for the alert that counts their mistakes.
        secretJson(FindingSchema.parse(finding), ["raisedBy"]),
      ],
    );

  async function version(from: Db, orgId: string, id: string, number?: number) {
    const { rows } = await from.query<VersionRow>(
      `${VERSION} WHERE v.org_id = $1 AND v.design_id = $2 AND ($3::int IS NULL OR v.version = $3)
        ORDER BY v.version DESC LIMIT 1`,
      [orgId, id, number ?? null],
    );
    return rows[0] ? toVersion(rows[0]) : null;
  }

  async function review(from: Db, orgId: string, id: string): Promise<DesignReview | null> {
    if (!z.uuid().safeParse(id).success) return null;
    const { rows } = await from.query<ReviewRow>(
      "SELECT * FROM design_reviews WHERE org_id = $1 AND id = $2",
      [orgId, id],
    );
    return rows[0] ? toReview(rows[0]) : null;
  }

  /** Puts a draft together from what's saved now, so its findings are never a stale copy. */
  async function compose(from: Db, row: RecordRow): Promise<Decision> {
    const sentBack =
      row.status === "sent-back" && row.decided_name && row.decided_at
        ? { by: row.decided_name, at: iso(row.decided_at), reasons: row.reasons ?? "" }
        : null;
    const rest = {
      reviewId: row.review_id,
      revision: row.revision,
      team: row.team,
      sha256: row.sha256,
      sentBack,
      origin: toOrigin(row.origin),
    };
    if (row.issued !== null) {
      // Signed: what was issued, plus only what may change after.
      const issued = DecisionRecordSchema.parse(JSON.parse(row.issued));
      return { ...rest, record: { ...issued, status: row.status, replacedBy: row.replaced_by } };
    }
    const at = row.review_id ? await review(from, row.org_id, row.review_id) : null;
    const design = at && (await version(from, row.org_id, at.designId, at.version));
    if (!at || !design) throw new Error(`Decision ${row.id} has lost its review`);
    const { agents, models, systems, ...draft } = row.body;
    const found = await findings(from, at.id);
    const open = new Set(found.filter((f) => f.status === "open").map((f) => f.id));
    const record: DecisionRecord = {
      ...draft,
      id: row.id,
      kind: "design",
      status: row.status,
      findings: found,
      openPoints: draft.openPoints.filter((p) => p.kind === "gap" || open.has(p.findingId)),
      signature: null,
      replaces: row.replaces,
      replacedBy: row.replaced_by,
      designId: at.designId,
      designName: design.design.name,
      versions: {
        design: at.version,
        designSha256: design.sha256,
        rules: at.rules,
        agents,
        models,
        ...(systems && { systems }),
      },
      submittedAt: design.submittedAt,
      stage: design.stage,
    };
    return { ...rest, record };
  }

  /** Everything the audit log has on a design: its versions, decisions and exceptions. */
  async function auditOf(from: Db, orgId: string, designId: string): Promise<AuditEntry[]> {
    const { rows } = await from.query<{
      at: Date;
      by: string | null;
      action: string;
      detail: Record<string, unknown>;
    }>(
      `SELECT l.at, p.name AS by, l.action, l.detail
         FROM audit_log l LEFT JOIN people p ON p.id = l.actor_id
        WHERE l.org_id = $1
          AND (l.detail->>'design' = $2
               OR l.detail->>'decision' IN (SELECT id FROM decision_records WHERE design_id = $2)
               OR l.detail->>'exception' IN (SELECT id FROM design_exceptions WHERE design_id = $2))
        ORDER BY l.id`,
      [orgId, designId],
    );
    return rows.map((row) => ({ ...row, at: iso(row.at) }));
  }

  async function editsOf(from: Db, decisionId: string): Promise<EditEntry[]> {
    const { rows } = await from.query<{
      revision: number;
      by: string;
      edited_at: Date;
      before: Partial<Draft>;
    }>(
      `SELECT e.revision, e.edited_at, e.before, p.name AS by
         FROM decision_edits e JOIN people p ON p.id = e.edited_by
        WHERE e.decision_id = $1 ORDER BY e.revision`,
      [decisionId],
    );
    return rows.map(({ revision, by, before, edited_at }) => ({
      revision,
      by,
      at: iso(edited_at),
      before,
    }));
  }

  async function exceptionsOf(
    from: Db,
    orgId: string,
    only: { reviewId?: string; teamIds?: readonly string[] } = {},
  ): Promise<ExceptionView[]> {
    const { rows } = await from.query<{
      id: string;
      design_id: string;
      design_name: string;
      team_id: string;
      team_name: string;
      decision_id: string;
      decision_status: DecisionRecord["status"];
      level: Finding["level"];
      finding_id: string;
      rule: string;
      title: string;
      reason: string;
      accepted_by: string;
      by_name: string;
      accepted_at: Date;
      ends_on: string;
      days_left: number;
      extends: string | null;
      asked_by: string | null;
      asked_at: Date | null;
      asked_note: string | null;
      owner_id: string | null;
      owner_name: string | null;
      closed_by: string | null;
      closed_at: Date | null;
      closed_reason: string | null;
    }>(
      // An extension covers the same finding, so a request for the fix stays with it.
      `SELECT e.*, e.ends_on::text AS ends_on, p.name AS by_name, e.ends_on - ${TODAY} AS days_left,
              d.name AS design_name, t.id AS team_id, t.name AS team_name, f.level,
              r.id AS decision_id, r.status AS decision_status,
              q.asked_by, q.asked_at, q.note AS asked_note, w.person_id AS owner_id,
              w.name AS owner_name, z.name AS closed_by, c.closed_at, c.reason AS closed_reason
         FROM design_exceptions e
         JOIN people p ON p.id = e.accepted_by
         JOIN designs d ON d.id = e.design_id
         JOIN project_teams t ON t.id = d.team_id
         JOIN design_findings f ON f.review_id = e.review_id AND f.id = e.finding_id
         JOIN decision_records r ON r.review_id = e.review_id
         LEFT JOIN LATERAL (
           SELECT a.name AS asked_by, x.asked_at, x.note
             FROM exception_fix_requests x
             JOIN design_exceptions o ON o.id = x.exception_id
             JOIN people a ON a.id = x.asked_by
            WHERE o.review_id = e.review_id AND o.finding_id = e.finding_id
            ORDER BY x.asked_at DESC LIMIT 1) q ON true
         LEFT JOIN LATERAL (
           SELECT o.person_id, a.name FROM accountable_owners o JOIN people a ON a.id = o.person_id
            WHERE o.exception_id = e.id ORDER BY o.id DESC LIMIT 1) w ON true
         LEFT JOIN exception_closures c ON c.exception_id = e.id
         LEFT JOIN people z ON z.id = c.closed_by
        WHERE e.org_id = $1
          AND ($2::uuid IS NULL OR e.review_id = $2)
          AND ($3::text[] IS NULL OR d.team_id = ANY($3::text[]))
          AND NOT EXISTS (SELECT 1 FROM design_exceptions n WHERE n.extends = e.id)
        ORDER BY e.ends_on, e.id`,
      [orgId, only.reviewId ?? null, only.teamIds ?? null],
    );
    const order = { ending: 0, ended: 1, current: 2, closed: 3 };
    return rows
      .map((row): ExceptionView => ({
        ...ExceptionSchema.parse({
          id: row.id,
          designId: row.design_id,
          findingId: row.finding_id,
          rule: row.rule,
          title: row.title,
          reason: row.reason,
          acceptedBy: { id: row.accepted_by, name: row.by_name },
          acceptedAt: iso(row.accepted_at),
          endsOn: row.ends_on,
          extends: row.extends,
        }),
        designName: row.design_name,
        team: { id: row.team_id, name: row.team_name },
        decisionId: row.decision_id,
        level: row.level,
        state:
          row.closed_at || ["superseded", "sent-back", "rejected"].includes(row.decision_status)
            ? "closed"
            : row.days_left < 0
              ? "ended"
              : row.days_left <= ENDING_DAYS
                ? "ending"
                : "current",
        daysLeft: row.days_left,
        fixAsked:
          row.asked_by && row.asked_at
            ? { by: row.asked_by, at: iso(row.asked_at), note: row.asked_note }
            : null,
        riskOwner:
          row.owner_id && row.owner_name ? { id: row.owner_id, name: row.owner_name } : null,
        closed:
          row.closed_by && row.closed_at
            ? { by: row.closed_by, at: iso(row.closed_at), reason: row.closed_reason ?? "" }
            : null,
      }))
      .sort((a, b) => order[a.state] - order[b.state]);
  }

  /**
   * The team answers the findings before anyone has decided, so the draft for that version ends with
   * nobody having signed it. The record says who took it back, and keeps the findings.
   */
  async function takeBack(tx: Db, orgId: string, designId: string, version: number, byId: string) {
    const { rows } = await tx.query<{ id: string; review_id: string; status: string }>(
      `SELECT k.id, k.review_id, k.status FROM decision_records k
         JOIN design_reviews r ON r.id = k.review_id
        WHERE r.org_id = $1 AND r.design_id = $2 AND r.design_version = $3 FOR UPDATE OF k`,
      [orgId, designId, version],
    );
    const draft = rows[0];
    if (draft?.status !== "draft") {
      throw new DesignRefused("changed", "It has just been decided. Open it again to see how.");
    }
    await tx.query(
      `UPDATE decision_records
          SET status = 'sent-back', decided_by = $2, decided_at = now(), reasons = $3
        WHERE id = $1`,
      [draft.id, byId, secret("Taken back by the requester, to answer the findings.")],
    );
    await tx.query(
      "UPDATE design_reviews SET status = 'sent-back', updated_at = now() WHERE id = $1",
      [draft.review_id],
    );
    await audit(tx, byId, orgId, "decision.take-back", { decision: draft.id, design: designId });
  }

  /** Takes the draft for deciding, and holds it until the transaction ends. */
  async function takeDraft(
    tx: Db,
    orgId: string,
    id: string,
    byId: string,
    /** The revision the person saw, when it matters. */
    revision?: number,
  ) {
    await tx.query("SELECT 1 FROM decision_records WHERE id = $1 FOR UPDATE", [id]);
    const { rows } = await tx.query<RecordRow>(`${RECORD} AND r.org_id = $1 AND r.id = $2`, [
      orgId,
      id,
    ]);
    const row = rows[0];
    if (!row) throw new DesignRefused("missing", "No such decision.");
    if (row.status !== "draft") {
      throw new DesignRefused("decided", `${id} is already ${row.status.replace("-", " ")}.`);
    }
    const mine = await tx.query(
      "SELECT 1 FROM design_versions WHERE design_id = $1 AND submitted_by = $2 LIMIT 1",
      [row.design_id, byId],
    );
    if (mine.rows.length) {
      throw new DesignRefused(
        "own-design",
        "You submitted this design, so someone else decides it.",
      );
    }
    if (revision !== undefined && revision !== row.revision) {
      throw new DesignRefused(
        "changed",
        "Someone changed this draft while you had it open. Look at it again first.",
      );
    }
    return row;
  }

  return {
    /** Saves a new design and its first version. Its review starts separately. */
    submit: (
      orgId: string,
      design: { name: string; teamId: string; aiSystem: boolean },
      s: Submission,
    ) =>
      db.transaction(async (tx) => {
        const { rows } = await tx.query<{ id: string }>(
          "INSERT INTO designs (org_id, team_id, name, ai_system) VALUES ($1, $2, $3, $4) RETURNING id",
          [orgId, design.teamId, design.name, design.aiSystem],
        );
        const id = rows[0]?.id;
        if (!id) throw new Error("The design wasn't saved");
        await addVersion(tx, orgId, id, 1, s);
        return { id, version: 1 };
      }),

    /** A design that came back returns as its next version. */
    resubmit: (orgId: string, id: string, s: Submission) =>
      db.transaction(async (tx) => {
        // The design's row is held, so two people can't make the same version.
        await tx.query("SELECT 1 FROM designs WHERE id = $1 FOR UPDATE", [id]);
        const last = await version(tx, orgId, id);
        if (!last) throw new DesignRefused("missing", "No such design.");
        const { rows } = await tx.query<{ status: ReviewStatus }>(
          "SELECT status FROM design_reviews WHERE design_id = $1 AND design_version = $2",
          [id, last.version],
        );
        const status = rows[0]?.status;
        if (status === "queued" || status === "running") {
          throw new DesignRefused(
            "not-ready",
            `The AI reviewers are still on version ${last.version}. Send a new version once they've finished.`,
          );
        }
        // A rejected design stays rejected. An earlier version that's still approved can move on.
        if (status === "rejected") {
          const { rows: stands } = await tx.query(
            `SELECT 1 FROM decision_records
              WHERE design_id = $1 AND kind = 'design' AND status = 'signed'`,
            [id],
          );
          if (!stands.length) {
            throw new DesignRefused(
              "decided",
              "This design was rejected, so it can't have a new version. Start a new design for a different approach.",
            );
          }
        }
        if (status === "drafted") await takeBack(tx, orgId, id, last.version, s.byId);
        await addVersion(tx, orgId, id, last.version + 1, s);
        return { id, version: last.version + 1 };
      }),

    /** Every design with where it is now, or only these teams', or only one. */
    async list(orgId: string, teamIds?: readonly string[], id?: string): Promise<DesignSummary[]> {
      const { rows } = await db.query<
        VersionRow & {
          team_id: string;
          team_name: string;
          architect: string | null;
          review_id: string | null;
          review_status: ReviewStatus | null;
          review_started: Date | null;
          tasks: Task[] | null;
          gaps: string[] | null;
          answers: Handed[] | null;
          decision_id: string | null;
          decision_status: DecisionRecord["status"] | null;
          decided_at: Date | null;
          open_findings: number;
          to_answer: number;
          issued: string | null;
          high: number;
          medium: number;
          accepted: number;
          raised_by: string[];
          updated_at: Date;
          origin: OriginRow | null;
        }
      >(
        `SELECT DISTINCT ON (d.id) v.*, d.name, d.ai_system, d.trace_id, p.name AS by_name,
                t.id AS team_id, t.name AS team_name, a.name AS architect,
                r.id AS review_id, r.status AS review_status,
                r.created_at AS review_started, r.tasks, r.gaps, r.answers,
                k.id AS decision_id, k.status AS decision_status, k.decided_at,
                (SELECT count(*)::int FROM design_findings f
                  WHERE f.review_id = r.id AND f.status = 'open') AS open_findings,
                (SELECT count(*)::int FROM design_findings f WHERE f.review_id = r.id
                    AND f.status = 'open' AND f.level = 'high') AS high,
                (SELECT count(*)::int FROM design_findings f WHERE f.review_id = r.id
                    AND f.status = 'open' AND f.level = 'medium') AS medium,
                (SELECT count(*)::int FROM design_findings f WHERE f.review_id = r.id
                    AND f.status = 'open' AND r.status = 'drafted'
                    AND NOT EXISTS (SELECT 1 FROM finding_claims c
                                     WHERE c.review_id = f.review_id AND c.finding_id = f.id)) AS to_answer,
                k.issued,
                 (SELECT count(*)::int FROM design_findings f WHERE f.review_id = r.id
                    AND f.status = 'accepted') AS accepted,
                ARRAY(SELECT DISTINCT raised.by FROM design_findings f
                       CROSS JOIN LATERAL jsonb_array_elements_text(f.body -> 'raisedBy') AS raised (by)
                       WHERE f.review_id = r.id AND f.status = 'open') AS raised_by,
                GREATEST(v.submitted_at, r.updated_at, k.decided_at,
                         (SELECT max(m.written_at) FROM design_messages m
                           WHERE m.design_id = d.id)) AS updated_at,
                ${ORIGIN_OF_REVIEW}
           FROM designs d
           JOIN project_teams t ON t.id = d.team_id
           LEFT JOIN people a ON a.id = t.architect_id
           JOIN design_versions v ON v.design_id = d.id
           JOIN people p ON p.id = v.submitted_by
           LEFT JOIN design_reviews r ON r.design_id = d.id AND r.design_version = v.version
           LEFT JOIN decision_records k ON k.review_id = r.id
          WHERE d.org_id = $1 AND ($2::text[] IS NULL OR d.team_id = ANY($2::text[]))
            AND ($3::text IS NULL OR d.id = $3)
          ORDER BY d.id DESC, v.version DESC`,
        [orgId, teamIds ?? null, id ?? null],
      );
      return rows.map((row) => ({
        id: row.design_id,
        name: row.name,
        team: { id: row.team_id, name: row.team_name, architect: row.architect },
        aiSystem: row.ai_system,
        traceId: row.trace_id,
        version: row.version,
        submittedBy: { id: row.submitted_by, name: row.by_name },
        submittedAt: iso(row.submitted_at),
        missing: row.missing,
        review:
          row.review_id && row.review_status
            ? { id: row.review_id, status: row.review_status }
            : null,
        decision:
          row.decision_id && row.decision_status
            ? { id: row.decision_id, status: row.decision_status }
            : null,
        origin: toOrigin(row.origin),
        openFindings: row.decision_id
          ? row.open_findings
          : (row.answers ?? []).reduce((all, each) => all + each.found, 0),
        toAnswer: row.to_answer,
        serious: { high: row.high, medium: row.medium },
        accepted: row.accepted,
        reviewers: [
          ...new Set(
            [
              ...row.raised_by,
              ...(row.tasks ?? []).flatMap((task) =>
                ["running", "failed"].includes(task.status) ? [task.agent] : [],
              ),
            ].map(agentName),
          ),
        ],
        updatedAt: iso(row.updated_at),
        ...placeOf({
          architect: row.architect,
          missing: row.missing,
          submittedAt: iso(row.submitted_at),
          toAnswer: row.to_answer,
          withConditions: hasConditions(row.issued),
          review:
            row.review_status && row.review_started
              ? {
                  status: row.review_status,
                  startedAt: iso(row.review_started),
                  decidedAt: row.decided_at ? iso(row.decided_at) : null,
                  tasks: row.tasks ?? [],
                  gaps: row.gaps ?? [],
                }
              : null,
        }),
      }));
    },

    /** The team a design belongs to, or null when it isn't in this organisation. */
    async teamOf(orgId: string, id: string): Promise<string | null> {
      const { rows } = await db.query<{ team_id: string }>(
        "SELECT team_id FROM designs WHERE org_id = $1 AND id = $2",
        [orgId, id],
      );
      return rows[0]?.team_id ?? null;
    },

    version: (orgId: string, id: string, number?: number) => version(db, orgId, id, number),

    /** Every version, newest first, with how its review went. */
    async versions(orgId: string, id: string) {
      const { rows } = await db.query<{
        version: number;
        by_id: string;
        by: string;
        submitted_at: Date;
        missing: Part[];
        review_id: string | null;
        review_status: ReviewStatus | null;
        decision_id: string | null;
        decision_status: DecisionRecord["status"] | null;
        to_answer: number;
        issued: string | null;
        origin: OriginRow | null;
      }>(
        `SELECT v.version, p.id AS by_id, p.name AS by, v.submitted_at, v.missing, r.id AS review_id,
                r.status AS review_status, k.id AS decision_id, k.status AS decision_status,
                (SELECT count(*)::int FROM design_findings f WHERE f.review_id = r.id
                    AND f.status = 'open' AND r.status = 'drafted'
                    AND NOT EXISTS (SELECT 1 FROM finding_claims c
                                     WHERE c.review_id = f.review_id AND c.finding_id = f.id)) AS to_answer,
                k.issued,
                ${ORIGIN_OF_REVIEW}
           FROM design_versions v
           JOIN people p ON p.id = v.submitted_by
           LEFT JOIN design_reviews r ON r.design_id = v.design_id AND r.design_version = v.version
           LEFT JOIN decision_records k ON k.review_id = r.id
          WHERE v.org_id = $1 AND v.design_id = $2 ORDER BY v.version DESC`,
        [orgId, id],
      );
      return rows.map((row) => ({
        version: row.version,
        submittedBy: { id: row.by_id, name: row.by },
        submittedAt: iso(row.submitted_at),
        missing: row.missing,
        status: statusOf(
          row.missing,
          row.review_status ?? undefined,
          row.to_answer,
          hasConditions(row.issued),
        ),
        review:
          row.review_id && row.review_status
            ? { id: row.review_id, status: row.review_status }
            : null,
        decision:
          row.decision_id && row.decision_status
            ? { id: row.decision_id, status: row.decision_status }
            : null,
        origin: toOrigin(row.origin),
      }));
    },

    async files(id: string, number: number) {
      const { rows } = await db.query<{ name: string; sha256: string; bytes: number }>(
        "SELECT name, sha256, bytes FROM design_files WHERE design_id = $1 AND version = $2 ORDER BY name",
        [id, number],
      );
      return rows;
    },

    /** Queues the review of a whole version, against the rules in use now. */
    startReview: (orgId: string, id: string, number: number, rules: RulesVersion) =>
      db.transaction(async (tx) => {
        const at = await version(tx, orgId, id, number);
        if (!at) throw new DesignRefused("missing", "No such design.");
        if (at.missing.length) {
          throw new DesignRefused("not-ready", "The design isn't complete yet.");
        }
        if (at.textDeletedAt) throw new DesignRefused("not-ready", TEXT_GONE);
        const { rows } = await tx.query<ReviewRow>(
          `INSERT INTO design_reviews (org_id, design_id, design_version, rules_version, rules)
           VALUES ($1, $2, $3, $4, $5::jsonb) RETURNING *`,
          [orgId, id, number, rules.version, JSON.stringify(rules)],
        );
        if (!rows[0]) throw new Error("The review wasn't saved");
        const review = toReview(rows[0]);
        await enqueue(tx, {
          orgId,
          kind: DESIGN_REVIEW,
          ref: review.id,
          traceId: at.design.traceId,
        });
        return review;
      }),

    /** Complete designs whose latest version has no review yet, the oldest first. */
    async unstarted(orgId: string): Promise<{ id: string; version: number }[]> {
      const { rows } = await db.query<{ id: string; version: number }>(
        `SELECT v.design_id AS id, v.version FROM design_versions v
          WHERE v.org_id = $1 AND v.missing = '[]' AND v.text_deleted_at IS NULL
            AND v.version = (SELECT max(l.version) FROM design_versions l
                              WHERE l.design_id = v.design_id)
            AND NOT EXISTS (SELECT 1 FROM design_reviews r
                             WHERE r.design_id = v.design_id AND r.design_version = v.version)
          ORDER BY v.submitted_at, v.design_id`,
        [orgId],
      );
      return rows;
    },

    /** Queues a stopped review again. It carries on from the step that failed. */
    carryOn: (orgId: string, id: string, byId: string): Promise<void> =>
      db.transaction(async (tx) => {
        const at = await version(tx, orgId, id);
        const { rows } = await tx.query<{ id: string; status: ReviewStatus }>(
          `SELECT id, status FROM design_reviews
            WHERE org_id = $1 AND design_id = $2 AND design_version = $3 FOR UPDATE`,
          [orgId, id, at?.version ?? 0],
        );
        const stopped = rows[0]?.status === "stopped" ? rows[0] : null;
        const job = stopped && (await latest(tx, { kind: DESIGN_REVIEW, ref: stopped.id }));
        if (!job || !(await resume(tx, job.id))) {
          throw new DesignRefused("not-ready", "This review hasn't stopped.");
        }
        await tx.query(
          "UPDATE design_reviews SET status = 'queued', gaps = '[]', updated_at = now() WHERE id = $1",
          [job.ref],
        );
        await audit(tx, byId, orgId, "review.carry-on", { design: id, review: job.ref });
      }),

    /** What the last reviewed version left behind: its findings, and what was decided. */
    async before(orgId: string, id: string, number: number) {
      const { rows } = await db.query<{
        id: string;
        review_id: string;
        design_version: number;
        status: string;
        reasons: string | null;
      }>(
        `SELECT d.id, d.review_id, d.status, d.reasons, r.design_version
           FROM decision_records d JOIN design_reviews r ON r.id = d.review_id
          WHERE d.org_id = $1 AND d.design_id = $2 AND d.kind = 'design' AND r.design_version < $3
          ORDER BY r.design_version DESC`,
        [orgId, id, number],
      );
      const last = rows[0];
      const claims = last
        ? await db.query<{ finding_id: string; note: string }>(
            "SELECT finding_id, note FROM finding_claims WHERE review_id = $1",
            [last.review_id],
          )
        : { rows: [] };
      // The tests before go-live can show that a signed design was wrong. The next version answers it.
      const { rows: wrong } = await db.query<{
        id: string;
        design_version: number;
        signoff: { designWrong?: string | null };
      }>(
        `SELECT g.id, r.design_version, r.signoff
           FROM decision_records g JOIN reviews r ON r.id = g.go_live_review_id
          WHERE g.org_id = $1 AND g.design_id = $2 AND r.design_version < $3
          ORDER BY g.decided_at DESC`,
        [orgId, id, number],
      );
      return {
        claims: Object.fromEntries(claims.rows.map((row) => [row.finding_id, row.note])),
        findings: last
          ? (await findings(db, last.review_id)).filter((each) => each.status !== "fixed")
          : [],
        decisions: [
          ...wrong.flatMap(({ id: record, design_version: on, signoff }) =>
            signoff.designWrong
              ? `${record}, on version ${String(on)}: the tests before go-live showed the design was wrong. ${signoff.designWrong}`
              : [],
          ),
          ...rows.map(
            (row) =>
              `${row.id}, on version ${String(row.design_version)}: ${row.status.replace("-", " ")}. ${row.reasons ?? ""}`,
          ),
        ],
      };
    },

    review: (orgId: string, id: string) => review(db, orgId, id),
    findings: (reviewId: string) => findings(db, reviewId),

    /** Saves how a review is going. */
    async progress(
      id: string,
      change: Partial<Pick<DesignReview, "status" | "briefs" | "tasks" | "gaps">> & {
        answers?: HandedOver[];
        /** Left out, it stays as it is. */
        pdfNote?: string | null;
      },
    ): Promise<void> {
      await db.query(
        `UPDATE design_reviews
            SET status = COALESCE($2, status), briefs = COALESCE($3::jsonb, briefs),
                tasks = COALESCE($4::jsonb, tasks), gaps = COALESCE($5::jsonb, gaps),
                answers = COALESCE($6::jsonb, answers),
                pdf_note = CASE WHEN $7 THEN $8 ELSE pdf_note END, updated_at = now()
          WHERE id = $1`,
        [
          id,
          change.status ?? null,
          // Which rules each brief hands out is counted in the database (rule-use.ts).
          secretJson(change.briefs, ["rules"]),
          secretJson(change.tasks),
          secretJson(change.gaps),
          secretJson(change.answers?.map((each) => ({ ...each, found: each.findings.length }))),
          change.pdfNote !== undefined,
          change.pdfNote ?? null,
        ],
      );
    },

    /** Saves the findings and the draft together, and hands the review to the named architect. */
    draft: (at: DesignReview, found: Finding[], draft: Draft): Promise<string> =>
      db.transaction(async (tx) => {
        for (const finding of found) await saveFinding(tx, at.id, finding);
        const { rows } = await tx.query<{ id: string }>(
          `INSERT INTO decision_records (org_id, kind, design_id, review_id, body, replaces)
           VALUES ($1, 'design', $2, $3, $4::jsonb,
                   (SELECT id FROM decision_records
                     WHERE design_id = $2 AND kind = 'design' AND status = 'signed'))
           RETURNING id`,
          [at.orgId, at.designId, at.id, secretJson(draft)],
        );
        const id = rows[0]?.id;
        if (!id) throw new Error("The draft wasn't saved");
        await tx.query(
          "INSERT INTO decision_agents (decision_id, ref) SELECT DISTINCT $1, unnest($2::text[])",
          [id, draft.agents],
        );
        // The draft's findings take the place of the provisional ones. What each one checked stays.
        const { rows: held } = await tx.query<{ answers: Handed[] }>(
          "SELECT answers FROM design_reviews WHERE id = $1 FOR UPDATE",
          [at.id],
        );
        const answers = (held[0]?.answers ?? []).map((each) => ({ ...each, findings: [] }));
        await tx.query(
          "UPDATE design_reviews SET status = 'drafted', updated_at = now(), answers = $2::jsonb WHERE id = $1",
          [at.id, secretJson(answers)],
        );
        const { rows: saved } = await tx.query<RecordRow>(`${RECORD} AND r.id = $1`, [id]);
        if (!saved[0]) throw new Error("The draft wasn't saved");
        // The format is checked before anyone sees it.
        DecisionRecordSchema.parse((await compose(tx, saved[0])).record);
        return id;
      }),

    /** The register, newest first. */
    async decisions(orgId: string, filter: DecisionFilter = {}): Promise<Decision[]> {
      const { rows } = await db.query<RecordRow>(
        `${RECORD} AND r.org_id = $1 AND ($2::text[] IS NULL OR r.status = ANY($2::text[]))
            AND ($3::text IS NULL OR d.id = $3)
            AND ($4::text IS NULL OR t.id = $4)
            AND ($5::text IS NULL OR (r.decided_by = $5 AND r.issued IS NOT NULL))
            AND ($6::text IS NULL OR strpos(lower(d.name || ' ' || d.id || ' ' || r.id), lower($6)) > 0)
            AND ($7::text IS NULL OR ${workedOnBy("$7")})
            AND ($8::date IS NULL OR (r.decided_at AT TIME ZONE 'Australia/Sydney')::date >= $8::date)
            AND ($9::date IS NULL OR (r.decided_at AT TIME ZONE 'Australia/Sydney')::date <= $9::date)
          ORDER BY r.created_at DESC, r.id DESC`,
        [
          orgId,
          filter.statuses ?? null,
          filter.system ?? null,
          filter.projectTeam ?? null,
          filter.signedBy ?? null,
          filter.words ?? null,
          filter.agent ?? null,
          filter.from ?? null,
          filter.to ?? null,
        ],
      );
      const found = await Promise.all(rows.map((row) => compose(db, row)));
      // The record is sealed, so its outcome can only be read here and not in the query.
      return filter.outcome ? found.filter((each) => outcomeOf(each) === filter.outcome) : found;
    },

    async decision(orgId: string, id: string): Promise<Decision | null> {
      const { rows } = await db.query<RecordRow>(`${RECORD} AND r.org_id = $1 AND r.id = $2`, [
        orgId,
        id,
      ]);
      return rows[0] ? compose(db, rows[0]) : null;
    },

    /**
     * Changes the words of a draft before anyone decides it. What was there is kept, and a change
     * made on top of someone else's is refused.
     */
    editDraft: (orgId: string, id: string, edit: DraftEdit, byId: string): Promise<Decision> =>
      db.transaction(async (tx) => {
        const row = await takeDraft(tx, orgId, id, byId, edit.revision);
        const { summary, conditions, tradeOffs, openPoints } = edit;
        const change: Partial<Draft> = {
          ...(summary === undefined ? {} : { summary }),
          ...(conditions === undefined ? {} : { conditions }),
          ...(tradeOffs === undefined ? {} : { tradeOffs }),
        };
        if (openPoints) {
          const shown = (await compose(tx, row)).record.openPoints;
          if (openPoints.length !== shown.length) {
            throw new DesignRefused(
              "wrong",
              "An open point can be reworded, not added or removed.",
            );
          }
          if (shown.some((point, i) => point.kind === "gap" && point.text !== openPoints[i])) {
            throw new DesignRefused("wrong", "A gap can't be reworded.");
          }
          // One whose finding was accepted isn't shown, so it's passed over and kept as it was.
          let next = 0;
          change.openPoints = row.body.openPoints.map((point) =>
            JSON.stringify(point) === JSON.stringify(shown[next])
              ? { ...point, text: openPoints[next++] ?? point.text }
              : point,
          );
        }
        const keys = (Object.keys(change) as (keyof Draft)[]).filter(
          (key) => JSON.stringify(change[key]) !== JSON.stringify(row.body[key]),
        );
        if (!keys.length) return compose(tx, row);
        const body = { ...row.body, ...change };
        const revision = row.revision + 1;
        await tx.query(
          "UPDATE decision_records SET body = $2::jsonb, revision = $3 WHERE id = $1",
          [id, secretJson(body), revision],
        );
        await tx.query(
          `INSERT INTO decision_edits (decision_id, revision, before, edited_by)
           VALUES ($1, $2, $3::jsonb, $4)`,
          [
            id,
            revision,
            secretJson(Object.fromEntries(keys.map((key) => [key, row.body[key]]))),
            byId,
          ],
        );
        await audit(tx, byId, orgId, "decision.edit", {
          decision: id,
          design: row.design_id,
          revision,
          parts: keys,
        });
        const decision = await compose(tx, { ...row, body, revision });
        const parsed = DecisionRecordSchema.safeParse(decision.record);
        if (!parsed.success) {
          throw new DesignRefused(
            "wrong",
            parsed.error.issues[0]?.message ?? "The draft isn't whole.",
          );
        }
        return decision;
      }),

    /**
     * A person adds a finding the agents didn't raise. It weighs on the draft as theirs do: a high
     * one holds up the signature, and a medium one brings its fix as a condition. The suggested
     * decision can only get stricter. The revision goes up, so nobody signs without seeing it.
     */
    addFinding: (
      orgId: string,
      id: string,
      given: NewFinding,
      by: { id: string; name: string },
    ): Promise<string> =>
      db.transaction(async (tx) => {
        const row = await takeDraft(tx, orgId, id, by.id);
        const at = await review(tx, orgId, row.review_id ?? "");
        const design = at && (await version(tx, orgId, at.designId, at.version));
        if (!at || !design) throw new Error(`Decision ${id} has lost its review`);
        const used = await rules(tx).version(orgId, at.rules.version ?? 0);
        const rule = used?.rules.find((each) => each.id === given.rule);
        if (!rule) {
          throw new DesignRefused("wrong", `${given.rule} isn't in the rules this review used.`);
        }
        if (rule.strength === "must" && given.level !== "high") {
          throw new DesignRefused("wrong", `${rule.id} is a must, so breaking it is high.`);
        }
        const { evidence } = given;
        if (evidence.kind === "quoted") {
          if (design.textDeletedAt) throw new DesignRefused("not-ready", TEXT_GONE);
          if (!quoteIsIn(design.text, evidence.quote)) {
            throw new DesignRefused(
              "wrong",
              "Those words aren't in the design. Copy one passage of 12 letters or more exactly.",
            );
          }
        }
        const found = await findings(tx, at.id);
        const next = Math.max(0, ...found.map((each) => Number(each.id.slice(2)))) + 1;
        const finding: Finding = {
          ...given,
          id: `F-${String(next).padStart(2, "0")}`,
          ...{ raisedBy: [], reasons: [], addedBy: by },
          ...{ status: "open", fixedAt: null, exceptionId: null },
        };
        await saveFinding(tx, at.id, finding);
        const order: DesignResult[] = ["approve", "approve-with-conditions", "send-back"];
        const needs = resultFor([finding]);
        const { body } = row;
        const draft: Draft = {
          ...body,
          result: order.indexOf(needs) > order.indexOf(body.result) ? needs : body.result,
          openPoints: [
            ...body.openPoints,
            { kind: "open-finding", findingId: finding.id, text: finding.title },
          ],
          conditions:
            finding.level === "medium"
              ? [
                  ...body.conditions,
                  {
                    text: `${finding.id}: ${finding.fix}`.slice(0, 4000),
                    owner: "Requester",
                    dueOn: today(30),
                  },
                ]
              : body.conditions,
        };
        const revision = row.revision + 1;
        await tx.query(
          "UPDATE decision_records SET body = $2::jsonb, revision = $3 WHERE id = $1",
          [id, secretJson(draft), revision],
        );
        DecisionRecordSchema.parse((await compose(tx, { ...row, body: draft, revision })).record);
        await audit(tx, by.id, orgId, "finding.add", {
          ...{ decision: id, design: at.designId, review: at.id },
          ...{ finding: finding.id, rule: finding.rule, level: finding.level },
        });
        return finding.id;
      }),

    /** Says what a draft should come to. Saying it again replaces it. It changes nothing else. */
    recommend: (
      orgId: string,
      id: string,
      input: { result: DesignResult; note: string; byId: string; revision?: number },
    ): Promise<void> =>
      db.transaction(async (tx) => {
        const row = await takeDraft(tx, orgId, id, input.byId, input.revision);
        await tx.query(
          `INSERT INTO decision_recommendations (decision_id, person_id, org_id, result, note)
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (decision_id, person_id) DO UPDATE
             SET result = EXCLUDED.result, note = EXCLUDED.note, recommended_at = now()`,
          [id, input.byId, orgId, input.result, secret(input.note)],
        );
        await audit(tx, input.byId, orgId, "decision.recommend", {
          ...{ decision: id, design: row.design_id, result: input.result },
        });
      }),

    /** What reviewers recommended on a decision, the first one first. */
    async recommendations(decisionId: string): Promise<Recommendation[]> {
      const { rows } = await db.query<{
        person_id: string;
        by: string;
        result: DesignResult;
        note: string;
        recommended_at: Date;
      }>(
        `SELECT r.person_id, r.result, r.note, r.recommended_at, p.name AS by
           FROM decision_recommendations r JOIN people p ON p.id = r.person_id
          WHERE r.decision_id = $1 ORDER BY r.recommended_at`,
        [decisionId],
      );
      return rows.map(({ person_id: personId, by, result, note, recommended_at }) => ({
        ...{ personId, by, result, note, at: iso(recommended_at) },
      }));
    },

    edits: (decisionId: string) => editsOf(db, decisionId),
    auditOf: (orgId: string, designId: string) => auditOf(db, orgId, designId),

    /** A signed decision's evidence pack, exactly as it was built. */
    async pack(orgId: string, id: string): Promise<{ html: string; sha256: string } | null> {
      const { rows } = await db.query<{ html: string; sha256: string }>(
        `SELECT p.html, p.sha256 FROM decision_packs p JOIN decision_records r ON r.id = p.decision_id
          WHERE r.org_id = $1 AND r.id = $2`,
        [orgId, id],
      );
      return rows[0] ?? null;
    },

    /** The evidence packs of these decisions, by the decision's id. */
    async packs(orgId: string, ids: readonly string[]) {
      const { rows } = await db.query<{ id: string; html: string; sha256: string }>(
        `SELECT p.decision_id AS id, p.html, p.sha256
           FROM decision_packs p JOIN decision_records r ON r.id = p.decision_id
          WHERE r.org_id = $1 AND r.id = ANY($2::text[])`,
        [orgId, ids],
      );
      return new Map(rows.map(({ id, ...pack }) => [id, pack]));
    },

    /** The fingerprint of each decision's evidence pack, by the decision's id. */
    async packPrints(orgId: string, ids: readonly string[]): Promise<Map<string, string>> {
      const { rows } = await db.query<{ id: string; sha256: string }>(
        `SELECT p.decision_id AS id, p.sha256
           FROM decision_packs p JOIN decision_records r ON r.id = p.decision_id
          WHERE r.org_id = $1 AND r.id = ANY($2::text[])`,
        [orgId, ids],
      );
      return new Map(rows.map((row) => [row.id, row.sha256]));
    },

    /** Accepts one open finding until a date. The exception is a record of its own. */
    acceptFinding: (
      orgId: string,
      decisionId: string,
      findingId: string,
      input: { reason: string; endsOn: string; byId: string },
    ): Promise<string> =>
      db.transaction(async (tx) => {
        const row = await takeDraft(tx, orgId, decisionId, input.byId);
        const reviewId = row.review_id ?? "";
        const finding = (await findings(tx, reviewId)).find((f) => f.id === findingId);
        if (!finding) throw new DesignRefused("missing", "No such finding.");
        if (finding.status !== "open") {
          throw new DesignRefused("decided", `${findingId} is already ${finding.status}.`);
        }
        if (input.endsOn <= today()) {
          throw new DesignRefused("wrong", "Pick an end date after today.");
        }
        const { rows } = await tx.query<{ id: string }>(
          `INSERT INTO design_exceptions
             (org_id, design_id, review_id, finding_id, rule, title, reason, accepted_by, ends_on)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
          [
            orgId,
            row.design_id,
            reviewId,
            findingId,
            finding.rule,
            secret(finding.title),
            secret(input.reason),
            input.byId,
            input.endsOn,
          ],
        );
        const exceptionId = rows[0]?.id;
        if (!exceptionId) throw new Error("The exception wasn't saved");
        await saveFinding(tx, reviewId, { ...finding, status: "accepted", exceptionId });
        await tx.query("UPDATE decision_records SET revision = revision + 1 WHERE id = $1", [
          decisionId,
        ]);
        await audit(tx, input.byId, orgId, "finding.accept", {
          decision: decisionId,
          finding: findingId,
          exception: exceptionId,
          endsOn: input.endsOn,
        });
        return exceptionId;
      }),

    /**
     * The exceptions about to end first, then the ones that have ended. One that was extended isn't
     * here: its new one is.
     */
    exceptions: (
      orgId: string,
      only?: { reviewId?: string; teamIds?: readonly string[] },
    ): Promise<ExceptionView[]> => exceptionsOf(db, orgId, only),

    /** Asks the project team for the fix, instead of extending the exception. It's asked once. */
    askForFix: (orgId: string, id: string, input: { note: string | null; byId: string }) =>
      db.transaction(async (tx) => {
        await tx.query("SELECT 1 FROM design_exceptions WHERE id = $1 FOR UPDATE", [id]);
        const exception = (await exceptionsOf(tx, orgId)).find((each) => each.id === id);
        if (!exception) {
          throw new DesignRefused("missing", "No such exception, or it's been extended.");
        }
        if (exception.state === "closed") {
          throw new DesignRefused("decided", "A newer decision has taken this one's place.");
        }
        if (exception.fixAsked) {
          throw new DesignRefused("decided", `${exception.fixAsked.by} has already asked for it.`);
        }
        await tx.query(
          "INSERT INTO exception_fix_requests (exception_id, note, asked_by) VALUES ($1, $2, $3)",
          [id, secret(input.note), input.byId],
        );
        await audit(tx, input.byId, orgId, "exception.ask-fix", {
          exception: id,
          design: exception.designId,
          finding: exception.findingId,
        });
      }),

    /**
     * Extends an exception by 30 days from its end, or from today if that has passed. Someone has to
     * own the risk first, and it can't be whoever approves the longer time.
     */
    extendException: (orgId: string, id: string, input: { reason: string; byId: string }) =>
      db.transaction(async (tx) => {
        const now = (await exceptionsOf(tx, orgId)).find((each) => each.id === id);
        if (now?.closed) {
          throw new DesignRefused("decided", `${now.closed.by} has already closed this one.`);
        }
        if (now && now.state !== "closed") {
          if (!now.riskOwner) {
            throw new DesignRefused("wrong", "Name who owns the risk before you extend it.");
          }
          if (now.riskOwner.id === input.byId) {
            throw new DesignRefused(
              "wrong",
              "You own this risk, so another reviewer has to extend it.",
            );
          }
        }
        const { rows } = await tx.query<{ id: string; ends_on: string }>(
          `INSERT INTO design_exceptions
             (org_id, design_id, review_id, finding_id, rule, title, reason, accepted_by, ends_on, extends)
           SELECT org_id, design_id, review_id, finding_id, rule, title, $3, $4,
                  GREATEST(ends_on, ${TODAY}) + 30, id
             FROM design_exceptions e
            WHERE org_id = $1 AND id = $2
              AND NOT EXISTS (SELECT 1 FROM design_exceptions n WHERE n.extends = e.id)
              AND EXISTS (SELECT 1 FROM decision_records r
                           WHERE r.review_id = e.review_id AND r.status IN ('draft', 'signed'))
           RETURNING id, ends_on::text AS ends_on`,
          [orgId, id, secret(input.reason), input.byId],
        );
        const added = rows[0];
        if (!added) {
          throw new DesignRefused(
            "missing",
            "No such exception, or it's been extended or replaced already.",
          );
        }
        // The risk is still the same person's.
        await tx.query(
          `INSERT INTO accountable_owners (org_id, exception_id, person_id, set_by)
           SELECT org_id, $2, person_id, set_by FROM accountable_owners
            WHERE exception_id = $1 ORDER BY id DESC LIMIT 1`,
          [id, added.id],
        );
        await audit(tx, input.byId, orgId, "exception.extend", {
          exception: added.id,
          extends: id,
          endsOn: added.ends_on,
        });
        return { id: added.id, endsOn: added.ends_on };
      }),

    /** Closes an exception because its gap is gone, and says what showed it. It's said once. */
    closeException: (orgId: string, id: string, input: { reason: string; byId: string }) =>
      db.transaction(async (tx) => {
        await tx.query("SELECT 1 FROM design_exceptions WHERE id = $1 FOR UPDATE", [id]);
        const exception = (await exceptionsOf(tx, orgId)).find((each) => each.id === id);
        if (!exception) {
          throw new DesignRefused("missing", "No such exception, or it's been extended.");
        }
        if (exception.state === "closed") {
          throw new DesignRefused("decided", "This exception is closed already.");
        }
        const { rows } = await tx.query<{ status: string }>(
          "SELECT status FROM decision_records WHERE id = $1",
          [exception.decisionId],
        );
        // Before the signature its finding is accepted because of it, so it has to stand.
        if (rows[0]?.status === "draft") {
          throw new DesignRefused("not-ready", "Its decision hasn't been signed yet.");
        }
        await tx.query(
          `INSERT INTO exception_closures (exception_id, org_id, reason, closed_by)
           VALUES ($1, $2, $3, $4)`,
          [id, orgId, secret(input.reason), input.byId],
        );
        await audit(tx, input.byId, orgId, "exception.close", {
          exception: id,
          design: exception.designId,
          finding: exception.findingId,
        });
      }),

    /** Sends the design back to its team. The draft and its findings stay on the trail. */
    sendBack: (
      orgId: string,
      id: string,
      input: { reasons: string; byId: string; revision?: number },
    ): Promise<void> =>
      db.transaction(async (tx) => {
        const row = await takeDraft(tx, orgId, id, input.byId, input.revision);
        await tx.query(
          `UPDATE decision_records
              SET status = 'sent-back', decided_by = $2, decided_at = now(), reasons = $3
            WHERE id = $1`,
          [id, input.byId, secret(input.reasons)],
        );
        const at = await review(tx, orgId, row.review_id ?? "");
        if (at) {
          const place = { designId: at.designId, version: at.version, reviewId: at.id };
          await threatModels(tx).lock(orgId, { ...place, decisionId: id }, input.byId);
        }
        await tx.query(
          "UPDATE design_reviews SET status = 'sent-back', updated_at = now() WHERE id = $1",
          [row.review_id],
        );
        await audit(tx, input.byId, orgId, "decision.send-back", {
          decision: id,
          design: row.design_id,
        });
      }),

    /**
     * Signs the draft as it stands, and locks it. A signed record for an earlier version of the
     * same design becomes superseded, and the two link to each other. A rejection is signed the same
     * way, but takes nothing's place: a version that was approved before stays approved.
     */
    sign: (
      orgId: string,
      id: string,
      input: {
        result: "approve" | "approve-with-conditions" | "reject";
        conditions: DecisionRecord["conditions"];
        reasons: string;
        byId: string;
        byName: string;
        /** The revision the person read, so nobody signs words they haven't seen. */
        revision?: number;
      },
    ): Promise<Decision> =>
      db.transaction(async (tx) => {
        const row = await takeDraft(tx, orgId, id, input.byId, input.revision);
        const { record } = await compose(tx, row);
        const at = await review(tx, orgId, row.review_id ?? "");
        const design = at && (await version(tx, orgId, at.designId, at.version));
        if (!at || !design) throw new Error(`Decision ${id} has lost its design`);
        const exceptions = await exceptionsOf(tx, orgId, { reviewId: at.id });
        const stop = whyNotSigned(record, at.gaps, exceptions);
        const rejects = input.result === "reject";
        const status = rejects ? "rejected" : "signed";
        // An open finding is a reason to reject a design, so it doesn't stop that.
        if (stop && !(rejects && stop.reason === "high-open")) {
          throw new DesignRefused(stop.reason, stop.message);
        }
        const medium = record.findings.some((f) => f.level === "medium" && f.status === "open");
        if (medium && !rejects && !input.conditions.length) {
          throw new DesignRefused(
            "wrong",
            "A medium finding is open, so add a condition with a date.",
          );
        }
        const { rows: old } = await tx.query<{ id: string }>(
          `SELECT id FROM decision_records
            WHERE design_id = $1 AND kind = 'design' AND status = 'signed' FOR UPDATE`,
          [row.design_id],
        );
        const replaces = rejects ? null : (old[0]?.id ?? null);
        const now = new Date().toISOString();
        const parsed = DecisionRecordSchema.safeParse({
          ...record,
          status,
          result: input.result,
          conditions: input.conditions,
          replaces,
          signature: {
            by: { id: input.byId, name: input.byName },
            at: now,
            reasons: input.reasons,
          },
        });
        if (!parsed.success) {
          throw new DesignRefused(
            "wrong",
            parsed.error.issues[0]?.message ?? "The record isn't whole.",
          );
        }
        if (replaces) {
          await tx.query(
            "UPDATE decision_records SET status = 'superseded', replaced_by = $2 WHERE id = $1",
            [replaces, id],
          );
        }
        const issued = JSON.stringify(parsed.data);
        await tx.query(
          `UPDATE decision_records
              SET status = $8, issued = $2, sha256 = $3, decided_by = $4, decided_at = $5,
                  reasons = $6, replaces = $7
            WHERE id = $1`,
          [
            ...[id, secret(issued), sha256(issued), input.byId, now],
            ...[secret(input.reasons), replaces, status],
          ],
        );
        await tx.query("UPDATE design_reviews SET status = $2, updated_at = now() WHERE id = $1", [
          row.review_id,
          status,
        ]);
        await audit(tx, input.byId, orgId, rejects ? "decision.reject" : "decision.sign", {
          decision: id,
          design: row.design_id,
          result: input.result,
          sha256: sha256(issued),
          replaces,
        });
        // What was known about the threats when it was signed. It can't be written again now.
        const threatModel = await threatModels(tx).lock(
          orgId,
          { designId: at.designId, version: at.version, reviewId: at.id, decisionId: id },
          input.byId,
        );
        // Built now and kept as it is, so a later change can't reach it.
        const used = await rules(tx).version(orgId, at.rules.version ?? 0);
        const { rows: before } = await tx.query<Omit<EarlierVersion, "at"> & { at: Date }>(
          `SELECT d.id, r.design_version AS version, d.status, d.decided_at AS at, d.reasons,
                  p.name AS by
             FROM decision_records d
             JOIN design_reviews r ON r.id = d.review_id
             JOIN people p ON p.id = d.decided_by
            WHERE d.org_id = $1 AND d.design_id = $2 AND d.id <> $3 AND d.status <> 'draft'
            ORDER BY d.decided_at`,
          [orgId, row.design_id, id],
        );
        const html = buildDesignPack({
          brand: await brandOf(tx, orgId),
          rules: used?.rules ?? [],
          earlier: before.map((each) => ({ ...each, at: iso(each.at) })),
          // A diagram that can't be drawn keeps its words, and never stops a signature.
          drawn: await drawnIn(design.text).catch(() => new Map()),
          record: parsed.data,
          sha256: sha256(issued),
          design,
          review: at,
          origin: toOrigin(row.origin),
          exceptions,
          threatModel,
          edits: await editsOf(tx, id),
          audit: await auditOf(tx, orgId, row.design_id),
        });
        await tx.query(
          "INSERT INTO decision_packs (decision_id, html, sha256) VALUES ($1, $2, $3)",
          [id, secret(html), sha256(html)],
        );
        await audit(tx, input.byId, orgId, "decision.pack", {
          decision: id,
          design: row.design_id,
          sha256: sha256(html),
        });
        const { rows } = await tx.query<RecordRow>(`${RECORD} AND r.id = $1`, [id]);
        if (!rows[0]) throw new Error("The decision wasn't saved");
        return compose(tx, rows[0]);
      }),
  };
}

export type Designs = ReturnType<typeof designs>;

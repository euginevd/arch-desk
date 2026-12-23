import { createHash } from "node:crypto";
import {
  type Brief,
  type DecisionRecord,
  DecisionRecordSchema,
  type Design,
  type Exception,
  ExceptionSchema,
  type Finding,
  FindingSchema,
  type Part,
  type RulesVersion,
  type Task,
} from "@arch-desk/schemas";
import { z } from "zod";
import type { Db } from "./db.ts";
import { enqueue, latest, resume } from "./jobs.ts";

// Designs, their reviews, the findings, and what a named architect decides. The database keeps
// decided records as they were (016_designs.sql). This file gives the plain reasons.

/** The job that reviews one version of a design. Its ref is the review's id. */
export const DESIGN_REVIEW = "design-review";

/** Why something can't be done, in words for the person. */
export class DesignRefused extends Error {
  readonly reason:
    "missing" | "own-design" | "high-open" | "gap" | "decided" | "not-ready" | "wrong";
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
}

export type ReviewStatus = "queued" | "running" | "stopped" | "drafted" | "sent-back" | "signed";

export interface DesignSummary {
  id: string;
  name: string;
  team: { id: string; name: string };
  aiSystem: boolean;
  traceId: string;
  version: number;
  submittedBy: { id: string; name: string };
  submittedAt: string;
  missing: Part[];
  /** The review of the latest version, or null when intake sent it back or no rules are in use. */
  review: { id: string; status: ReviewStatus } | null;
  openFindings: number;
}

export interface DesignVersion {
  design: { id: string; name: string; aiSystem: boolean; orgId: string; traceId: string };
  version: number;
  stage: Design["stage"];
  source: Design["source"];
  parts: Partial<Design["parts"]>;
  missing: Part[];
  text: string;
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
  createdAt: string;
  updatedAt: string;
}

/** What an agent drafts. The rest of the record comes from the database. */
export type Draft = Pick<
  DecisionRecord,
  "draftedBy" | "draftedAt" | "conditions" | "summary" | "openPoints" | "result" | "tradeOffs"
> & { agents: string[]; models: string[] };

/** A record with what the app knows about it that isn't part of the record itself. */
export interface Decision {
  record: DecisionRecord;
  reviewId: string | null;
  team: string;
  /** The issued record's fingerprint, once it's signed. */
  sha256: string | null;
  /** Who sent it back, and why. */
  sentBack: { by: string; at: string; reasons: string } | null;
}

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
  issued: string | null;
  sha256: string | null;
  decided_by: string | null;
  decided_name: string | null;
  decided_at: Date | null;
  reasons: string | null;
  replaces: string | null;
  replaced_by: string | null;
  team: string;
}

const RECORD = `
  SELECT r.*, p.name AS decided_name, t.name AS team
    FROM decision_records r
    JOIN designs d ON d.id = r.design_id
    JOIN project_teams t ON t.id = d.team_id
    LEFT JOIN people p ON p.id = r.decided_by
   WHERE r.kind = 'design'`;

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
         (design_id, version, org_id, stage, source, parts, missing, body, sha256, submitted_by)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7::jsonb, $8, $9, $10)`,
      [
        designId,
        version,
        orgId,
        s.stage,
        JSON.stringify(s.source),
        JSON.stringify(s.parts),
        JSON.stringify(s.missing),
        s.text,
        sha256(s.text),
        s.byId,
      ],
    );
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
        JSON.stringify(FindingSchema.parse(finding)),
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
    const rest = { reviewId: row.review_id, team: row.team, sha256: row.sha256, sentBack };
    if (row.issued !== null) {
      // Signed: what was issued, plus only what may change after.
      const issued = DecisionRecordSchema.parse(JSON.parse(row.issued));
      return { ...rest, record: { ...issued, status: row.status, replacedBy: row.replaced_by } };
    }
    const at = row.review_id ? await review(from, row.org_id, row.review_id) : null;
    const design = at && (await version(from, row.org_id, at.designId, at.version));
    if (!at || !design) throw new Error(`Decision ${row.id} has lost its review`);
    const { agents, models, ...draft } = row.body;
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
      },
      submittedAt: design.submittedAt,
      stage: design.stage,
    };
    return { ...rest, record };
  }

  /** Takes the draft for deciding, and holds it until the transaction ends. */
  async function takeDraft(tx: Db, orgId: string, id: string, byId: string) {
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
        if (status === "queued" || status === "running" || status === "drafted") {
          throw new DesignRefused(
            "not-ready",
            `Version ${last.version} is still being reviewed. Send a new version once it's decided.`,
          );
        }
        await addVersion(tx, orgId, id, last.version + 1, s);
        return { id, version: last.version + 1 };
      }),

    /** Every design, or only these teams'. */
    async list(orgId: string, teamIds?: readonly string[]): Promise<DesignSummary[]> {
      const { rows } = await db.query<
        VersionRow & {
          team_id: string;
          team_name: string;
          review_id: string | null;
          review_status: ReviewStatus | null;
          open_findings: number;
        }
      >(
        `SELECT DISTINCT ON (d.id) v.*, d.name, d.ai_system, d.trace_id, p.name AS by_name,
                t.id AS team_id, t.name AS team_name, r.id AS review_id, r.status AS review_status,
                (SELECT count(*)::int FROM design_findings f
                  WHERE f.review_id = r.id AND f.status = 'open') AS open_findings
           FROM designs d
           JOIN project_teams t ON t.id = d.team_id
           JOIN design_versions v ON v.design_id = d.id
           JOIN people p ON p.id = v.submitted_by
           LEFT JOIN design_reviews r ON r.design_id = d.id AND r.design_version = v.version
          WHERE d.org_id = $1 AND ($2::text[] IS NULL OR d.team_id = ANY($2::text[]))
          ORDER BY d.id DESC, v.version DESC`,
        [orgId, teamIds ?? null],
      );
      return rows.map((row) => ({
        id: row.design_id,
        name: row.name,
        team: { id: row.team_id, name: row.team_name },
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
        openFindings: row.open_findings,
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
        const { rows } = await tx.query<ReviewRow>(
          `INSERT INTO design_reviews (org_id, design_id, design_version, rules_version, rules)
           VALUES ($1, $2, $3, $4, $5::jsonb) RETURNING *`,
          [orgId, id, number, rules.version, JSON.stringify(rules)],
        );
        if (!rows[0]) throw new Error("The review wasn't saved");
        const review = toReview(rows[0]);
        await enqueue(tx, { orgId, kind: DESIGN_REVIEW, ref: review.id });
        return review;
      }),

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
      return {
        findings: last
          ? (await findings(db, last.review_id)).filter((each) => each.status !== "fixed")
          : [],
        decisions: rows.map(
          (row) =>
            `${row.id}, on version ${row.design_version}: ${row.status.replace("-", " ")}. ${row.reasons ?? ""}`,
        ),
      };
    },

    review: (orgId: string, id: string) => review(db, orgId, id),
    findings: (reviewId: string) => findings(db, reviewId),

    /** Saves how a review is going. */
    async progress(
      id: string,
      change: Partial<Pick<DesignReview, "status" | "briefs" | "tasks" | "gaps">>,
    ): Promise<void> {
      const json = (value: unknown) => (value === undefined ? null : JSON.stringify(value));
      await db.query(
        `UPDATE design_reviews
            SET status = COALESCE($2, status), briefs = COALESCE($3::jsonb, briefs),
                tasks = COALESCE($4::jsonb, tasks), gaps = COALESCE($5::jsonb, gaps),
                updated_at = now()
          WHERE id = $1`,
        [id, change.status ?? null, json(change.briefs), json(change.tasks), json(change.gaps)],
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
          [at.orgId, at.designId, at.id, JSON.stringify(draft)],
        );
        const id = rows[0]?.id;
        if (!id) throw new Error("The draft wasn't saved");
        await tx.query(
          "UPDATE design_reviews SET status = 'drafted', updated_at = now() WHERE id = $1",
          [at.id],
        );
        const { rows: saved } = await tx.query<RecordRow>(`${RECORD} AND r.id = $1`, [id]);
        if (!saved[0]) throw new Error("The draft wasn't saved");
        // The format is checked before anyone sees it.
        DecisionRecordSchema.parse((await compose(tx, saved[0])).record);
        return id;
      }),

    /** The register, newest first. */
    async decisions(
      orgId: string,
      statuses?: readonly DecisionRecord["status"][],
    ): Promise<Decision[]> {
      const { rows } = await db.query<RecordRow>(
        `${RECORD} AND r.org_id = $1 AND ($2::text[] IS NULL OR r.status = ANY($2::text[]))
          ORDER BY r.created_at DESC, r.id DESC`,
        [orgId, statuses ?? null],
      );
      return Promise.all(rows.map((row) => compose(db, row)));
    },

    async decision(orgId: string, id: string): Promise<Decision | null> {
      const { rows } = await db.query<RecordRow>(`${RECORD} AND r.org_id = $1 AND r.id = $2`, [
        orgId,
        id,
      ]);
      return rows[0] ? compose(db, rows[0]) : null;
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
        if (input.endsOn <= new Date().toISOString().slice(0, 10)) {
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
            finding.title,
            input.reason,
            input.byId,
            input.endsOn,
          ],
        );
        const exceptionId = rows[0]?.id;
        if (!exceptionId) throw new Error("The exception wasn't saved");
        await saveFinding(tx, reviewId, { ...finding, status: "accepted", exceptionId });
        await audit(tx, input.byId, orgId, "finding.accept", {
          decision: decisionId,
          finding: findingId,
          exception: exceptionId,
          endsOn: input.endsOn,
        });
        return exceptionId;
      }),

    /** The exceptions that end soonest first. One that was extended isn't here: its new one is. */
    async exceptions(orgId: string): Promise<Exception[]> {
      const { rows } = await db.query<{
        id: string;
        design_id: string;
        finding_id: string;
        rule: string;
        title: string;
        reason: string;
        accepted_by: string;
        by_name: string;
        accepted_at: Date;
        ends_on: string;
        extends: string | null;
      }>(
        `SELECT e.*, e.ends_on::text AS ends_on, p.name AS by_name
           FROM design_exceptions e JOIN people p ON p.id = e.accepted_by
          WHERE e.org_id = $1
            AND NOT EXISTS (SELECT 1 FROM design_exceptions n WHERE n.extends = e.id)
          ORDER BY e.ends_on, e.id`,
        [orgId],
      );
      return rows.map((row) =>
        ExceptionSchema.parse({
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
      );
    },

    /** Extends an exception by 30 days from its end, or from today if that has passed. */
    extendException: (orgId: string, id: string, input: { reason: string; byId: string }) =>
      db.transaction(async (tx) => {
        const { rows } = await tx.query<{ id: string; ends_on: string }>(
          `INSERT INTO design_exceptions
             (org_id, design_id, review_id, finding_id, rule, title, reason, accepted_by, ends_on, extends)
           SELECT org_id, design_id, review_id, finding_id, rule, title, $3, $4,
                  GREATEST(ends_on, current_date) + 30, id
             FROM design_exceptions e
            WHERE org_id = $1 AND id = $2
              AND NOT EXISTS (SELECT 1 FROM design_exceptions n WHERE n.extends = e.id)
           RETURNING id, ends_on::text AS ends_on`,
          [orgId, id, input.reason, input.byId],
        );
        const added = rows[0];
        if (!added) throw new DesignRefused("missing", "No such exception, or it's been extended.");
        await audit(tx, input.byId, orgId, "exception.extend", {
          exception: added.id,
          extends: id,
          endsOn: added.ends_on,
        });
        return { id: added.id, endsOn: added.ends_on };
      }),

    /** Sends the design back to its team. The draft and its findings stay on the trail. */
    sendBack: (
      orgId: string,
      id: string,
      input: { reasons: string; byId: string },
    ): Promise<void> =>
      db.transaction(async (tx) => {
        const row = await takeDraft(tx, orgId, id, input.byId);
        await tx.query(
          `UPDATE decision_records
              SET status = 'sent-back', decided_by = $2, decided_at = now(), reasons = $3
            WHERE id = $1`,
          [id, input.byId, input.reasons],
        );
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
     * same design becomes superseded, and the two link to each other.
     */
    sign: (
      orgId: string,
      id: string,
      input: {
        result: "approve" | "approve-with-conditions";
        conditions: DecisionRecord["conditions"];
        reasons: string;
        byId: string;
        byName: string;
      },
    ): Promise<Decision> =>
      db.transaction(async (tx) => {
        const row = await takeDraft(tx, orgId, id, input.byId);
        const { record } = await compose(tx, row);
        const at = await review(tx, orgId, row.review_id ?? "");
        if (at?.gaps.length || record.openPoints.some((point) => point.kind === "gap")) {
          throw new DesignRefused("gap", "This review has a gap, so it can't be signed.");
        }
        const high = record.findings.filter((f) => f.level === "high" && f.status === "open");
        if (high.length) {
          throw new DesignRefused(
            "high-open",
            `${high.map((f) => f.id).join(", ")} is high and still open. It's fixed in a new version, or accepted until a date, before anyone signs.`,
          );
        }
        const medium = record.findings.some((f) => f.level === "medium" && f.status === "open");
        if (medium && !input.conditions.length) {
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
        const replaces = old[0]?.id ?? null;
        const now = new Date().toISOString();
        const parsed = DecisionRecordSchema.safeParse({
          ...record,
          status: "signed",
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
              SET status = 'signed', issued = $2, sha256 = $3, decided_by = $4, decided_at = $5,
                  reasons = $6, replaces = $7
            WHERE id = $1`,
          [id, issued, sha256(issued), input.byId, now, input.reasons, replaces],
        );
        await tx.query(
          "UPDATE design_reviews SET status = 'signed', updated_at = now() WHERE id = $1",
          [row.review_id],
        );
        await audit(tx, input.byId, orgId, "decision.sign", {
          decision: id,
          design: row.design_id,
          result: input.result,
          sha256: sha256(issued),
          replaces,
        });
        const { rows } = await tx.query<RecordRow>(`${RECORD} AND r.id = $1`, [id]);
        if (!rows[0]) throw new Error("The decision wasn't saved");
        return compose(tx, rows[0]);
      }),
  };
}

export type Designs = ReturnType<typeof designs>;

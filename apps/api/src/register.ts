import { DESIGN_RESULT_LABEL, type DesignResult, type RecordStatus } from "@arch-desk/schemas";
import { partLabels } from "./design-pack.ts";
import type { Db } from "./db.ts";
import { type Origin, ORIGIN_OF_RECORD, type OriginRow, toOrigin } from "./origin.ts";
import { type Decision, type DecisionFilter, designs } from "./designs.ts";
import { threatModels } from "./threat-models.ts";

// The register of decisions: what to filter it by, the trail behind one record, and the signed
// ones as a file for risk and audit (docs/experience.md 2.3).

/** The team of agents that reviewed it. Assurance Team's go-live decisions join these later. */
export const REVIEWED_BY = "Architecture Team";

/** One signed decision, short. */
export interface RegisterRow {
  id: string;
  design: { id: string; name: string };
  result: DesignResult;
  status: RecordStatus;
  signedBy: string;
  signedAt: string;
  projectTeam: string;
  /** Set when the review was made in a coding agent, not here. */
  origin: Origin | null;
}

const STATUS_LABEL: Record<RecordStatus, string> = {
  draft: "Draft",
  "sent-back": "Sent back",
  signed: "Signed",
  superseded: "Superseded",
};

/**
 * One cell of a CSV file. A spreadsheet runs a cell that starts with one of these as a formula, so
 * it gets a quote mark in front and is only text. A design's name can say anything.
 */
export const csvCell = (value: string): string => {
  const safe = /^\s*[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
};

/** The day where the record was signed, as 2026-12-18. */
const day = (at: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Sydney" }).format(new Date(at));

const COLUMNS = [
  "system",
  "decision",
  "result",
  "signed by",
  "signed on",
  "team",
  "rules version",
  "agents",
  "status",
  "reviewed in",
  "note",
];

/** The signed decisions as CSV. Anything without a signature is left out, whatever was asked. */
export function decisionsCsv(decisions: readonly Decision[]): string {
  const rows = decisions.flatMap(({ record, origin }) =>
    record.signature
      ? [
          [
            record.designName,
            "Design",
            DESIGN_RESULT_LABEL[record.result],
            record.signature.by.name,
            day(record.signature.at),
            REVIEWED_BY,
            String(record.versions.rules.version ?? ""),
            record.versions.agents.join(" "),
            STATUS_LABEL[record.status],
            origin ? "A coding agent" : "arch-desk",
            origin?.rulesNote ?? "",
          ],
        ]
      : [],
  );
  return [COLUMNS, ...rows].map((row) => `${row.map(csvCell).join(",")}\r\n`).join("");
}

export function register(db: Db) {
  const store = designs(db);
  return {
    /** What the register can be filtered by, and how many there are of each status. */
    async filters(orgId: string, statuses?: readonly RecordStatus[]) {
      const { rows } = await db.query<{
        status: RecordStatus;
        design_id: string;
        design: string;
        team_id: string;
        team: string;
        by_id: string | null;
        by: string | null;
        agents: string[];
      }>(
        `SELECT r.status, ARRAY(SELECT ref FROM decision_agents a WHERE a.decision_id = r.id ORDER BY ref) AS agents, d.id AS design_id, d.name AS design, t.id AS team_id, t.name AS team,
                p.id AS by_id, p.name AS by
           FROM decision_records r
           JOIN designs d ON d.id = r.design_id
           JOIN project_teams t ON t.id = d.team_id
           LEFT JOIN people p ON p.id = r.decided_by AND r.issued IS NOT NULL
          WHERE r.org_id = $1 AND r.kind = 'design'
            AND ($2::text[] IS NULL OR r.status = ANY($2::text[]))`,
        [orgId, statuses ?? null],
      );
      const distinct = (items: { id: string; name: string }[]) =>
        [...new Map(items.map((each) => [each.id, each])).values()].sort((a, b) =>
          a.name.localeCompare(b.name, "en"),
        );
      const n = (status: RecordStatus) => rows.filter((row) => row.status === status).length;
      return {
        counts: {
          all: rows.length,
          draft: n("draft"),
          "sent-back": n("sent-back"),
          signed: n("signed"),
          superseded: n("superseded"),
        },
        systems: distinct(rows.map((row) => ({ id: row.design_id, name: row.design }))),
        teams: rows.length ? [{ id: "architecture", name: REVIEWED_BY }] : [],
        projectTeams: distinct(rows.map((row) => ({ id: row.team_id, name: row.team }))),
        /** Every agent and version that worked on one of these. */
        agents: distinct(rows.flatMap((row) => row.agents.map((ref) => ({ id: ref, name: ref })))),
        signers: distinct(
          rows.flatMap((row) => (row.by_id && row.by ? [{ id: row.by_id, name: row.by }] : [])),
        ),
      };
    },

    /** The last few that were signed. */
    async signed(orgId: string, limit: number): Promise<RegisterRow[]> {
      const { rows } = await db.query<{
        id: string;
        design_id: string;
        design: string;
        issued: string;
        status: RecordStatus;
        by: string;
        decided_at: Date;
        team: string;
        origin: OriginRow | null;
      }>(
        `SELECT r.id, d.id AS design_id, d.name AS design, r.issued,
                r.status, p.name AS by, r.decided_at, t.name AS team, ${ORIGIN_OF_RECORD}
           FROM decision_records r
           JOIN designs d ON d.id = r.design_id
           JOIN project_teams t ON t.id = d.team_id
           JOIN people p ON p.id = r.decided_by
          WHERE r.org_id = $1 AND r.kind = 'design' AND r.issued IS NOT NULL
          ORDER BY r.decided_at DESC, r.id DESC LIMIT $2`,
        [orgId, limit],
      );
      return rows.map((row) => ({
        id: row.id,
        design: { id: row.design_id, name: row.design },
        result: (JSON.parse(row.issued) as { result: DesignResult }).result,
        status: row.status,
        signedBy: row.by,
        signedAt: new Date(row.decided_at).toISOString(),
        projectTeam: row.team,
        origin: toOrigin(row.origin),
      }));
    },

    list: (orgId: string, filter: DecisionFilter) => store.decisions(orgId, filter),

    /** Everything that led to one record, oldest first where there's an order. */
    async trail(orgId: string, id: string, statuses?: readonly RecordStatus[]) {
      const decision = await store.decision(orgId, id);
      if (!decision || (statuses && !statuses.includes(decision.record.status))) return null;
      const { record, reviewId, sentBack, revision, team, sha256, origin } = decision;
      const { designId, versions } = record;
      const [at, edits, exceptions, others, audit, pack, threatModel] = await Promise.all([
        store.version(orgId, designId, versions.design),
        store.edits(id),
        store.exceptions(orgId, { reviewId: reviewId ?? "" }),
        store.decisions(orgId, {
          system: designId,
          // A version that was sent back is part of the trail. Someone else's open draft isn't.
          statuses: statuses && ["sent-back", "signed", "superseded"],
        }),
        store.auditOf(orgId, designId),
        store.pack(orgId, id),
        threatModels(db).current(orgId, designId, versions.design),
      ]);
      return {
        id,
        status: record.status,
        revision,
        origin,
        design: {
          id: designId,
          name: record.designName,
          version: versions.design,
          sha256: versions.designSha256,
          projectTeam: team,
          submittedBy: at?.submittedBy.name ?? null,
          submittedAt: record.submittedAt,
        },
        rules: versions.rules,
        agents: versions.agents,
        models: versions.models,
        reviewedBy: REVIEWED_BY,
        findings: record.findings.map(
          ({ id: finding, title, rule, level, status, exceptionId }) => ({
            id: finding,
            title,
            rule,
            level,
            status,
            exceptionId,
          }),
        ),
        draft: { by: record.draftedBy, at: record.draftedAt },
        edits: edits.map((edit) => ({
          revision: edit.revision,
          by: edit.by,
          at: edit.at,
          parts: partLabels(Object.keys(edit.before)),
          before: edit.before,
        })),
        signed: record.signature && {
          by: record.signature.by.name,
          at: record.signature.at,
          reasons: record.signature.reasons,
          result: record.result,
          sha256,
          packSha256: pack?.sha256 ?? null,
        },
        sentBack,
        /** `own` is true when it was written after the decision, so the pack doesn't have it. */
        threatModel: threatModel && {
          id: threatModel.id,
          sha256: threatModel.sha256,
          writtenBy: threatModel.writtenBy,
          writtenAt: threatModel.writtenAt,
          threats: threatModel.model.threats.length,
          own: threatModel.decision === null && record.status !== "draft",
        },
        replaces: record.replaces,
        replacedBy: record.replacedBy,
        exceptions,
        /** Every decision on this design that the person may see, oldest version first. */
        versions: others
          .map(({ record: each }) => ({
            id: each.id,
            version: each.versions.design,
            status: each.status,
            findings: each.findings.map(({ id: finding, title, level, status }) => ({
              id: finding,
              title,
              level,
              status,
            })),
          }))
          .sort((a, b) => a.version - b.version),
        audit,
      };
    },
  };
}

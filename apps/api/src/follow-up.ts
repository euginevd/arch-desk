import type { Condition, DesignResult, Finding } from "@arch-desk/schemas";
import { designSections } from "@arch-desk/checks";
import type { Db } from "./db.ts";
import { DesignRefused, designs } from "./designs.ts";
import { rules } from "./rules.ts";
import { secret } from "./vault.ts";

// What a named architect needs beyond one design (docs/experience.md 3): the conditions they set,
// how the same gap was decided before, the gaps that keep coming back, and what changed since the
// version before. All of it is worked out from what's saved. No model is called.

const DAY_MS = 86_400_000;
/** A condition is due soon this many days before its date. */
const SOON_DAYS = 14;
/** How far back a pattern looks, and how many designs make one. */
const PATTERN_DAYS = 90;
const PATTERN_LEAST = 2;
const PRECEDENTS = 3;

/** Today where the records are signed, as 2026-12-23. */
const today = (now = new Date()) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Sydney" }).format(now);

/** A condition of a decision that still stands. */
export interface ConditionView extends Condition {
  decisionId: string;
  /** Counted from 1, in the order the record has them. */
  n: number;
  design: { id: string; name: string };
  team: string;
  signedBy: string;
  state: "late" | "soon" | "later" | "done";
  /** Below zero once it's late. */
  daysLeft: number;
  /** Who answers for it being met. The record's own `owner` can be a role, such as "Project lead". */
  accountable: { id: string; name: string } | null;
  /** What's been said about it since, oldest first: evidence, or an architect asking for more. */
  evidence: ConditionSaid[];
  /** Who confirmed it, and what they saw. */
  done: { by: string; at: string; proof: string } | null;
}

export interface ConditionSaid {
  kind: "evidence" | "more";
  by: string;
  at: string;
  note: string;
  /** Where the evidence is kept. */
  reference: string | null;
}

/** Another design where the same rule was broken, and what was decided. */
export interface Precedent {
  decisionId: string;
  design: { id: string; name: string };
  result: DesignResult;
  by: string;
  at: string;
  /** What it was about there. */
  finding: string;
  rule: string;
  /** Set when the gap was accepted until a date. */
  acceptedUntil: string | null;
}

/** One rule that several designs have broken lately. */
export interface Pattern {
  rule: string;
  name: string;
  /** Each design, with the finding that shows it. */
  designs: { id: string; name: string; finding: string }[];
  days: number;
}

export interface Changes {
  /** The version it's compared with. */
  since: number;
  sections: { heading: string; before: string | null; after: string | null }[];
  /** How many sections this version has. */
  of: number;
  fixed: number;
  /** Findings that weren't on the version before. */
  fresh: number;
}

/** The sentences of each that the other doesn't have. */
export function differing(before: string, after: string): { before: string; after: string } {
  const split = (text: string) =>
    text.split(/(?<=[.!?])\s+|\n+/).flatMap((each) => each.trim() || []);
  const [was, is] = [split(before), split(after)];
  const without = (own: string[], other: string[]) =>
    own.filter((each) => !other.includes(each)).join(" ");
  return { before: without(was, is), after: without(is, was) };
}

export function followUp(db: Db) {
  const store = designs(db);

  /** Late first, then by date. The ones that are done come last. Every design's, or only one's. */
  async function conditions(orgId: string, designId?: string): Promise<ConditionView[]> {
    const { rows } = await db.query<{
      id: string;
      issued: string;
      design_id: string;
      design: string;
      team: string;
      by: string;
    }>(
      `SELECT r.id, r.issued, d.id AS design_id, d.name AS design, t.name AS team, p.name AS by
         FROM decision_records r
         JOIN designs d ON d.id = r.design_id
         JOIN project_teams t ON t.id = d.team_id
         JOIN people p ON p.id = r.decided_by
        WHERE r.org_id = $1 AND r.kind = 'design' AND r.status = 'signed'
          AND ($2::text IS NULL OR d.id = $2)`,
      [orgId, designId ?? null],
    );
    const { rows: done } = await db.query<{
      decision_id: string;
      n: number;
      proof: string;
      by: string;
      done_at: Date;
    }>(
      `SELECT c.decision_id, c.n, c.proof, c.done_at, p.name AS by
         FROM conditions_done c JOIN people p ON p.id = c.done_by WHERE c.org_id = $1`,
      [orgId],
    );
    const { rows: owners } = await db.query<{
      decision_id: string;
      n: number;
      id: string;
      name: string;
    }>(
      `SELECT DISTINCT ON (o.decision_id, o.n) o.decision_id, o.n, p.id, p.name
         FROM accountable_owners o JOIN people p ON p.id = o.person_id
        WHERE o.org_id = $1 AND o.decision_id IS NOT NULL
        ORDER BY o.decision_id, o.n, o.id DESC`,
      [orgId],
    );
    const { rows: said } = await db.query<
      Omit<ConditionSaid, "at"> & { decision_id: string; n: number; at: Date }
    >(
      `SELECT e.decision_id, e.n, e.kind, e.note, e.reference, e.at, p.name AS by
         FROM condition_evidence e JOIN people p ON p.id = e.by_id
        WHERE e.org_id = $1 ORDER BY e.id`,
      [orgId],
    );
    const now = Date.parse(today());
    const ORDER = { late: 0, soon: 1, later: 2, done: 3 };
    return rows
      .flatMap((row) =>
        (JSON.parse(row.issued) as { conditions: Condition[] }).conditions.map(
          ({ text, owner, dueOn }, i): ConditionView => {
            const here = (each: { decision_id: string; n: number }) =>
              each.decision_id === row.id && each.n === i + 1;
            const met = done.find(here);
            const owns = owners.find(here);
            const daysLeft = Math.round((Date.parse(dueOn) - now) / DAY_MS);
            return {
              ...{ text, owner, dueOn, daysLeft, n: i + 1, decisionId: row.id },
              design: { id: row.design_id, name: row.design },
              ...{ team: row.team, signedBy: row.by },
              state: met
                ? "done"
                : daysLeft < 0
                  ? "late"
                  : daysLeft <= SOON_DAYS
                    ? "soon"
                    : "later",
              accountable: owns ? { id: owns.id, name: owns.name } : null,
              evidence: said.filter(here).map(({ kind, by, at, note, reference }) => ({
                ...{ kind, by, note, reference },
                at: new Date(at).toISOString(),
              })),
              done: met
                ? { by: met.by, at: new Date(met.done_at).toISOString(), proof: met.proof }
                : null,
            };
          },
        ),
      )
      .sort((a, b) => ORDER[a.state] - ORDER[b.state] || a.dueOn.localeCompare(b.dueOn));
  }

  /**
   * Confirms a condition has been met, and says what showed it. It takes a named owner and evidence
   * nobody has questioned. It's said once, and stays.
   */
  async function meet(orgId: string, decision: string, n: number, proof: string, byId: string) {
    const found = (await conditions(orgId)).find(
      (each) => each.decisionId === decision && each.n === n,
    );
    if (!found) throw new DesignRefused("missing", "No such condition.");
    if (!found.done) {
      if (!found.accountable) {
        throw new DesignRefused("wrong", "Name who's accountable for it before you confirm it.");
      }
      if (found.evidence.at(-1)?.kind !== "evidence") {
        throw new DesignRefused(
          "not-ready",
          `${found.team} hasn't given any ${found.evidence.length ? "more " : ""}evidence yet.`,
        );
      }
    }
    await db.transaction(async (tx) => {
      await tx.query("SELECT 1 FROM decision_records WHERE id = $1 FOR UPDATE", [decision]);
      const { rows } = await tx.query(
        `INSERT INTO conditions_done (decision_id, n, org_id, proof, done_by)
         VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING RETURNING n`,
        [decision, n, orgId, secret(proof), byId],
      );
      if (!rows.length) throw new DesignRefused("changed", "Someone has already closed this one.");
      await tx.query(
        `INSERT INTO audit_log (actor_id, org_id, action, detail)
         VALUES ($1, $2, 'condition.done', $3::jsonb)`,
        [byId, orgId, JSON.stringify({ decision, design: found.design.id, condition: n })],
      );
    });
  }

  /** The rules most often broken lately, by more than one design. */
  async function patterns(orgId: string): Promise<Pattern[]> {
    const { rows } = await db.query<{ rule: string; id: string; name: string; finding: string }>(
      `SELECT DISTINCT ON (f.rule, d.id) f.rule, d.id, d.name, f.id AS finding
         FROM design_findings f
         JOIN design_reviews r ON r.id = f.review_id
         JOIN designs d ON d.id = r.design_id
        WHERE r.org_id = $1 AND r.created_at > now() - $2 * interval '1 day'
          -- Only what's on its newest reviewed version, so the link opens on it.
          AND r.design_version = (SELECT max(n.design_version) FROM design_reviews n
                                   WHERE n.design_id = d.id)
        ORDER BY f.rule, d.id, f.id`,
      [orgId, PATTERN_DAYS],
    );
    const inUse = (await rules(db).inUse(orgId))?.rules ?? [];
    return [...new Set(rows.map((row) => row.rule))]
      .map((rule) => ({
        rule,
        name: inUse.find((each) => each.id === rule)?.name ?? "",
        designs: rows.flatMap((row) =>
          row.rule === rule ? [{ id: row.id, name: row.name, finding: row.finding }] : [],
        ),
        days: PATTERN_DAYS,
      }))
      .filter((each) => each.name && each.designs.length >= PATTERN_LEAST)
      .sort((a, b) => b.designs.length - a.designs.length || a.rule.localeCompare(b.rule));
  }

  async function precedents(
    orgId: string,
    designId: string,
    broken: readonly string[],
  ): Promise<Precedent[]> {
    if (!broken.length) return [];
    const { rows } = await db.query<{
      id: string;
      design_id: string;
      name: string;
      status: string;
      issued: string | null;
      by: string;
      decided_at: Date;
      rule: string;
      body: Finding;
      ends_on: string | null;
    }>(
      // The newest decision on each design, and the finding on it that matters most.
      `SELECT DISTINCT ON (k.design_id) k.id, k.design_id, d.name, k.status, k.issued,
              p.name AS by, k.decided_at, f.rule, f.body,
              (SELECT max(e.ends_on)::text FROM design_exceptions e
                WHERE e.review_id = f.review_id AND e.finding_id = f.id) AS ends_on
         FROM decision_records k
         JOIN designs d ON d.id = k.design_id
         JOIN people p ON p.id = k.decided_by
         JOIN design_findings f ON f.review_id = k.review_id AND f.status <> 'fixed'
        WHERE k.org_id = $1 AND k.kind = 'design' AND k.design_id <> $2
          AND k.decided_at IS NOT NULL AND f.rule = ANY($3::text[])
          -- A team that takes its own design back hasn't decided anything.
          AND NOT EXISTS (SELECT 1 FROM design_versions v
                           WHERE v.design_id = k.design_id AND v.submitted_by = k.decided_by)
        ORDER BY k.design_id, k.decided_at DESC, array_position($3::text[], f.rule)`,
      [orgId, designId, broken],
    );
    return rows
      .map((row) => ({
        decisionId: row.id,
        design: { id: row.design_id, name: row.name },
        result: row.issued
          ? (JSON.parse(row.issued) as { result: DesignResult }).result
          : ("send-back" as const),
        by: row.by,
        at: new Date(row.decided_at).toISOString(),
        finding: row.body.title,
        rule: row.rule,
        acceptedUntil: row.ends_on,
      }))
      .sort((a, b) => b.at.localeCompare(a.at))
      .slice(0, PRECEDENTS);
  }

  /** What this version changed, or null when there's nothing to compare it with. */
  async function changes(
    orgId: string,
    designId: string,
    version: number,
    now: readonly Finding[],
  ): Promise<Changes | null> {
    const [is, was, versions] = await Promise.all([
      store.version(orgId, designId, version),
      store.version(orgId, designId, version - 1),
      store.versions(orgId, designId),
    ]);
    if (version < 2 || !is || !was || is.textDeletedAt || was.textDeletedAt) return null;
    const sections = designSections(is.text, is.parts, is.source.files);
    const older = designSections(was.text, was.parts, was.source.files);
    const review = versions.find((each) => each.version === version - 1)?.review;
    const before = review ? await store.findings(review.id) : [];
    const same = (heading: string) => (each: { heading: string }) => each.heading === heading;
    return {
      since: version - 1,
      sections: [
        ...sections.flatMap(({ heading, text }) => {
          const old = older.find(same(heading));
          if (old?.text === text) return [];
          return [
            old
              ? { heading, ...differing(old.text, text) }
              : { heading, before: null, after: text },
          ];
        }),
        ...older
          .filter(({ heading }) => !sections.some(same(heading)))
          .map(({ heading, text }) => ({ heading, before: text, after: null })),
      ],
      of: sections.length,
      fixed: now.filter((each) => each.status === "fixed").length,
      fresh: now.filter((each) => !before.some(({ id }) => id === each.id)).length,
    };
  }

  return {
    conditions,
    meet,
    patterns,

    /** What the review page shows beside one version of a design. null when there's no such one. */
    async brief(orgId: string, designId: string, version: number) {
      const at = (await store.versions(orgId, designId)).find((each) => each.version === version);
      if (!at) return null;
      const findings = at.review ? await store.findings(at.review.id) : [];
      const RANK = { high: 0, medium: 1, low: 2 };
      const broken = findings
        .filter((each) => each.status !== "fixed")
        .sort((a, b) => RANK[a.level] - RANK[b.level])
        .map((each) => each.rule);
      const [changed, before] = await Promise.all([
        changes(orgId, designId, version, findings),
        precedents(orgId, designId, [...new Set(broken)]),
      ]);
      return { changes: changed, precedents: before };
    },
  };
}

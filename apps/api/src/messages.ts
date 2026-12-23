import { DecisionRecordSchema, FindingSchema, type Part, type Task } from "@arch-desk/schemas";
import { agentLabel, agentName, inWords, toAdd } from "./board.ts";
import type { Db } from "./db.ts";
import { readName } from "./conversation.ts";
import { designs } from "./designs.ts";
import type { Worker } from "./roles.ts";

// Messages: what the agents and the architects have written to this person's project teams, newest
// first. Each one is read from the work it's about, so it says only what the design's own page would
// show this person. Only which ones they've read is saved for it. What a draft decision says isn't here: that's the
// architect's until it's signed or sent back.

export interface Message {
  /** The same each time, so what someone has read stays read. */
  id: string;
  kind:
    | "add-parts"
    | "review-done"
    | "finding"
    | "sent-back"
    | "signed"
    | "accepted"
    | "fix-asked"
    | "answer"
    /** An architect wrote it on the design (conversation.ts). */
    | "message";
  /** `agent` is an agent's name, such as "security-architect", or null for a person. */
  from: { name: string; agent: string | null };
  design: { id: string; name: string };
  /** The version it's about, or null when that's the latest. */
  version: number | null;
  /** The finding it's about, such as "F-01", when it's about one. */
  finding: string | null;
  title: string;
  words: string;
  at: string;
  unread: boolean;
}
type Found = Omit<Message, "unread">;

/** The most the inbox shows. */
export const MAX_MESSAGES = 50;

const iso = (value: Date | string) => new Date(value).toISOString();
const count = (n: number, noun: string) => `${String(n)} ${noun}${n === 1 ? "" : "s"}`;
/** A finding's title as a sentence. */
const sentence = (words: string) => (/[.?!]$/.test(words) ? words : `${words}.`);
const day = new Intl.DateTimeFormat("en-AU", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

export function inbox(db: Db) {
  async function find({
    orgId,
    id: me,
    teams,
  }: Pick<Worker, "orgId" | "id" | "teams">): Promise<Found[]> {
    const teamIds = teams.map((team) => team.id);
    if (!teamIds.length) return [];
    // Every query below is held to these designs, so another team's words are never even read.
    const own = await db.query<{ id: string; name: string; latest: number }>(
      `SELECT d.id, d.name, max(v.version)::int AS latest
         FROM designs d JOIN design_versions v ON v.design_id = d.id
        WHERE d.org_id = $1 AND d.team_id = ANY($2::text[]) GROUP BY d.id`,
      [orgId, teamIds],
    );
    const byId = new Map(own.rows.map((row) => [row.id, row]));
    const only = [orgId, [...byId.keys()], MAX_MESSAGES];

    const [intake, reviews, decided, answered, wrote, exceptions] = await Promise.all([
      db.query<{ design_id: string; version: number; missing: Part[]; submitted_at: Date }>(
        `SELECT design_id, version, missing, submitted_at FROM design_versions
          WHERE org_id = $1 AND design_id = ANY($2::text[]) AND missing <> '[]'
          ORDER BY submitted_at DESC LIMIT $3`,
        only,
      ),
      db.query<{
        id: string;
        design_id: string;
        version: number;
        tasks: Task[];
        found: unknown[] | null;
      }>(
        `SELECT r.id, r.design_id, r.design_version AS version, r.tasks,
                (SELECT jsonb_agg(f.body ORDER BY f.id) FROM design_findings f
                  WHERE f.review_id = r.id) AS found
           FROM design_reviews r
          WHERE r.org_id = $1 AND r.design_id = ANY($2::text[])
          ORDER BY r.updated_at DESC LIMIT $3`,
        only,
      ),
      db.query<{
        id: string;
        design_id: string;
        version: number;
        issued: string | null;
        reasons: string | null;
        by: string;
        decided_at: Date;
      }>(
        `SELECT r.id, r.design_id, v.design_version AS version, r.issued, r.reasons, p.name AS by,
                r.decided_at
           FROM decision_records r
           JOIN design_reviews v ON v.id = r.review_id
           JOIN people p ON p.id = r.decided_by
          WHERE r.org_id = $1 AND r.design_id = ANY($2::text[]) AND r.status <> 'draft'
          ORDER BY r.decided_at DESC LIMIT $3`,
        only,
      ),
      db.query<{
        id: string;
        design_id: string;
        version: number;
        finding_id: string;
        agent: string;
        question: string | null;
        about: "why" | "fix";
        answer: string;
        ended_at: Date;
      }>(
        `SELECT q.id, r.design_id, r.design_version AS version, q.finding_id, q.agent, q.question,
                q.about, q.answer, q.ended_at
           FROM finding_questions q JOIN design_reviews r ON r.id = q.review_id
          WHERE q.org_id = $1 AND r.design_id = ANY($2::text[]) AND q.status = 'answered'
          ORDER BY q.ended_at DESC LIMIT $3`,
        only,
      ),
      db.query<{
        id: string;
        design_id: string;
        finding_id: string | null;
        by: string;
        words: string;
        written_at: Date;
      }>(
        `SELECT m.id, m.design_id, m.finding_id, p.name AS by, m.words, m.written_at
           FROM design_messages m JOIN people p ON p.id = m.written_by
          WHERE m.org_id = $1 AND m.design_id = ANY($2::text[]) AND m.side = 'architect'
            AND m.written_by <> $4
          ORDER BY m.n DESC LIMIT $3`,
        [...only, me],
      ),
      designs(db).exceptions(orgId, { teamIds }),
    ]);
    // An exception knows its decision, and the decision's review knows the version.
    const covered = await db.query<{ id: string; version: number }>(
      `SELECT r.id, v.design_version AS version
         FROM decision_records r JOIN design_reviews v ON v.id = r.review_id
        WHERE r.id = ANY($1::text[])`,
      [exceptions.map((each) => each.decisionId)],
    );

    const about = (id: string, version: number | undefined) => {
      const design = byId.get(id);
      return {
        design: { id, name: design?.name ?? id },
        version: version === undefined || version === design?.latest ? null : version,
      };
    };
    const agent = (ref: string) => ({ name: agentLabel(ref), agent: agentName(ref) });
    const person = (name: string) => ({ name, agent: null });

    const sent: Found[] = [
      ...intake.rows.map((row): Found => ({
        id: `intake ${row.design_id} ${String(row.version)}`,
        kind: "add-parts",
        from: { name: "Intake check", agent: "intake" },
        ...about(row.design_id, row.version),
        finding: null,
        title: toAdd(row.missing),
        words: "The review can't start without it.",
        at: iso(row.submitted_at),
      })),
      ...reviews.rows.flatMap((row): Found[] => {
        // Until the chief architect has joined the draft, nobody can act on a finding.
        const join = row.tasks.find((task) => task.step === "join");
        if (join?.status !== "done" || !join.finishedAt || !row.found) return [];
        const found = FindingSchema.array()
          .parse(row.found)
          .filter((each) => each.status !== "fixed");
        const base = { ...about(row.design_id, row.version), at: join.finishedAt };
        return [
          {
            ...base,
            id: `review ${row.id}`,
            kind: "review-done",
            from: agent(join.agent),
            finding: null,
            title: "The review is done",
            words: `${found.length ? count(found.length, "finding") : "No problems found"}. A named architect decides next.`,
          },
          ...found.map((each): Found => ({
            ...base,
            id: `finding ${row.id} ${each.id}`,
            kind: "finding",
            from: {
              name: inWords(each.raisedBy.map(agentLabel)),
              agent: agentName(each.raisedBy[0] ?? ""),
            },
            finding: each.id,
            title: each.title,
            words: each.fix,
          })),
        ];
      }),
      ...decided.rows.map((row): Found => {
        const result =
          row.issued === null
            ? "send-back"
            : DecisionRecordSchema.parse(JSON.parse(row.issued)).result;
        return {
          id: `decision ${row.id}`,
          kind: row.issued === null ? "sent-back" : "signed",
          from: person(row.by),
          ...about(row.design_id, row.version),
          finding: null,
          title:
            result === "send-back"
              ? "Sent it back for a new version"
              : result === "approve"
                ? "Signed the design"
                : "Signed the design, with conditions",
          words: row.reasons ?? "",
          at: iso(row.decided_at),
        };
      }),
      ...answered.rows.map((row): Found => ({
        id: `answer ${row.id}`,
        kind: "answer",
        from: agent(row.agent),
        ...about(row.design_id, row.version),
        finding: row.finding_id,
        title: row.question
          ? `Answered: ${row.question}`
          : row.about === "fix"
            ? `How to fix ${row.finding_id}`
            : `Why ${row.finding_id} matters`,
        words: row.answer,
        at: iso(row.ended_at),
      })),
      ...wrote.rows.map((row): Found => ({
        id: readName(row.id),
        kind: "message",
        from: person(row.by),
        // It's on the design, whichever version is the latest.
        ...about(row.design_id, undefined),
        finding: row.finding_id,
        title: row.finding_id ? `Wrote to you about ${row.finding_id}` : "Wrote to you",
        words: row.words,
        at: iso(row.written_at),
      })),
      ...exceptions.flatMap((each): Found[] => {
        const version = covered.rows.find((row) => row.id === each.decisionId)?.version;
        const base = { ...about(each.designId, version), finding: each.findingId };
        const { fixAsked } = each;
        return [
          {
            ...base,
            id: `exception ${each.id}`,
            kind: "accepted",
            from: person(each.acceptedBy.name),
            title: `Accepted ${each.findingId} until ${day.format(new Date(each.endsOn))}`,
            words: each.reason,
            at: each.acceptedAt,
          },
          ...(fixAsked
            ? [
                {
                  ...base,
                  id: `fix ${each.designId} ${each.findingId} ${fixAsked.at}`,
                  kind: "fix-asked" as const,
                  from: person(fixAsked.by),
                  title: `Asked you to fix ${each.findingId}`,
                  words: fixAsked.note ?? sentence(each.title),
                  at: fixAsked.at,
                },
              ]
            : []),
        ];
      }),
    ];
    return sent.sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, MAX_MESSAGES);
  }

  return {
    async list(worker: Pick<Worker, "orgId" | "id" | "teams">): Promise<Message[]> {
      const found = await find(worker);
      const { rows } = await db.query<{ message: string }>(
        "SELECT message FROM message_reads WHERE person_id = $1 AND message = ANY($2::text[])",
        [worker.id, found.map((each) => each.id)],
      );
      const read = new Set(rows.map((row) => row.message));
      return found.map((each) => ({ ...each, unread: !read.has(each.id) }));
    },

    /** This person has read these. Anything that isn't in their inbox is left out. */
    async read(
      worker: Pick<Worker, "orgId" | "id" | "teams">,
      ids: readonly string[],
    ): Promise<void> {
      const theirs = (await find(worker)).map((each) => each.id).filter((id) => ids.includes(id));
      await db.query(
        `INSERT INTO message_reads (person_id, message)
         SELECT $1, unnest($2::text[]) ON CONFLICT DO NOTHING`,
        [worker.id, theirs],
      );
    },
  };
}

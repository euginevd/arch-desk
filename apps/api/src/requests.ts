import type { Approval, ApprovalStep } from "./approvals.ts";
import { blankCase, type CasePage, missingFrom } from "./business-case.ts";
import { cases, couldTake, openCase } from "./cases.ts";
import type { Db } from "./db.ts";
import { DesignRefused, sha256 } from "./designs.ts";
import {
  type Answers,
  ASKS,
  type CheckPage,
  type Costs,
  costsOf,
  couldFit,
  type CouldFit,
  earlyCheck,
  guessKind,
  type Kind,
  type Known,
  type Picked,
  type Size,
  type Worth,
} from "./early-check.ts";
import { emails } from "./emails.ts";
import { inventory } from "./inventory.ts";
import { enqueue } from "./jobs.ts";
import { can, CAN, signs, type Worker } from "./roles.ts";
import { requirements } from "./request-design.ts";
import { type Requirements, startingWith, missingIn } from "./requirements.ts";
import { rules } from "./rules.ts";
import {
  benefitsAreDue,
  type Build,
  buildsOf,
  buildTurn,
  couldBuild,
  couldManage,
  delivery,
  deliveryOf,
  type DeliveryView,
  managesProjects,
} from "./delivery.ts";
import { caseLeft, trailOf, type TrailStep } from "./trail.ts";
import { secret, secretJson } from "./vault.ts";

// Requests (docs/requests.md): someone says what the problem is, and the desk asks for what's missing
// (request-helper.ts). With no AI model they pick three answers instead. Either way they get a page. They use what's already there, or send it to their sponsor, who backs it or doesn't. That's the gate out of
// Initiate, and a decided page never changes.

export const REQUEST_RESULTS = ["go-ahead", "use-existing", "not-now"] as const;
export type RequestResult = (typeof REQUEST_RESULTS)[number];
export type RequestStatus = "open" | "reused" | "joined" | "withdrawn" | "sent" | "decided";

/** The answer the desk suggests to the sponsor (request-adviser.ts). */
export interface Advice {
  suggests: RequestResult;
  why: string;
  /** Something worth asking before they decide. */
  ask: string | null;
}
export interface RequestNote {
  id: string;
  by: string;
  own: boolean;
  words: string;
  at: string;
  /** It's about the business case, so it came after the sponsor's answer. */
  onCase: boolean;
}

/** Where the business case is, for a request that was backed. */
export interface CaseSummary {
  status: "open" | "sent" | "signed";
  /** Who's writing it, or null while nobody has picked it up. */
  writer: string | null;
  /** This person is writing it. */
  writes: boolean;
  /** This person could pick it up. */
  takes: boolean;
  /** Analysts are switched on, so one of them could write it. */
  analysts: boolean;
  drafting: boolean;
  /** Its sponsor sent it back. */
  returned: boolean;
}

export interface WorkRequestSummary {
  id: string;
  kind: Kind;
  words: string;
  /** What it's called, once the desk has read it. */
  title: string | null;
  status: RequestStatus;
  result: RequestResult | null;
  by: string;
  at: string;
  own: boolean;
  sponsor: string | null;
  /** Null until the questions are answered. */
  size: Size | null;
  /** It was sent to this person, decided or not. */
  backs: boolean;
  /** This person has to do something: decide it, or write or sign its business case. */
  waits: boolean;
  case: CaseSummary | null;
  /** Someone asked something about it, and this is who has to answer. */
  asks: "you" | "them" | null;
  /** Every step, who has it and since when. Empty for one that closed without being sent. */
  trail: TrailStep[];
  /** The day what it built was switched off, by a later request. Left out while it runs. */
  retiredOn?: string;
  /** What's before it is done, and this person could pick it up to design. */
  designs: boolean;
  /** The same, to run the project or to build what was signed. */
  takes: DeliveryView["takes"];
}
export interface RequestTurn {
  id: string;
  said: string;
  reply: string | null;
  /** The question it ends on: an answer's key, "worth", "sponsor" or nothing. */
  asks: string | null;
  status: "waiting" | "done" | "failed";
  problem: string | null;
}
export interface WorkRequest extends WorkRequestSummary {
  /** What they and the desk said. Only its author gets it. */
  talk: RequestTurn[];
  /** Who they named to back it, before it's sent. */
  namedSponsor: string | null;
  answers: Answers;
  /** What the problem costs in a year, once they've said how often it comes up. */
  costs: Costs | null;
  /** What they told the desk after their first message, one short fact each. */
  facts: string[];
  page: CheckPage;
  rulesVersion: number;
  /** The case itself, for whoever writes, signs or could pick it up, and a lead reviewer. */
  casePage: CasePage | null;
  /** What the case needs before it can be signed. */
  caseNeeds: string[];
  /** The desk could try the draft again. */
  caseFailed: boolean;
  caseSignedAt: string | null;
  /** What others approved after it was signed, the latest for each step. */
  approvals: Approval[];
  /** The one this person could write down now, or null. */
  records: ApprovalStep | null;
  /** The business requirements, for whoever can read the case. */
  requirements: Requirements | null;
  requirementsNeed: string[];
  requirementsDoneAt: string | null;
  /** This person can change them. */
  editsRequirements: boolean;
  /** This person can finish them. */
  finishes: boolean;
  /** Who picked it up to design. */
  architect: string | null;
  /** This person did. */
  designing: boolean;
  /** The draft or the design they started, for that architect alone. */
  draftId: string | null;
  designId: string | null;
  delivery: DeliveryView | null;
  /** Only its sponsor gets it. */
  advice: Advice | null;
  advising: boolean;
  notes: RequestNote[];
  /** Everyone who joined it, by name. */
  joined: string[];
  /** The request it went in with. */
  joinedTo: string | null;
  decided: { at: string; reasons: string } | null;
}

export interface Row {
  id: string;
  kind: Kind;
  status: RequestStatus;
  words: string;
  title: string | null;
  named_sponsor: string | null;
  answers: Answers;
  worth: Worth | null;
  facts: string[] | null;
  picks: Picked[] | null;
  advice: Advice | null;
  advice_status: "waiting" | "done" | "failed" | null;
  joined_to: string | null;
  /** Who wrote the last note. */
  last_note_by: string | null;
  page: CheckPage;
  rules_version: number;
  asked_by: string;
  asked_by_name: string;
  asked_at: Date;
  result: RequestResult | null;
  reasons: string | null;
  sponsor_id: string | null;
  sponsor_name: string | null;
  decided_at: Date | null;
  case_status: CaseSummary["status"] | null;
  case_draft: "waiting" | "done" | "failed" | null;
  case_page: CasePage | null;
  case_returned: boolean | null;
  case_signed_at: Date | null;
  writer_id: string | null;
  writer_name: string | null;
  requirements: Requirements | null;
  architect_id: string | null;
  architect_name: string | null;
  picked_at: Date | null;
  finished_at: Date | null;
  draft_id: string | null;
  design_id: string | null;
  design_status: string | null;
  design_at: Date | null;
  approvals: Approval[];
  manager_id: string | null;
  manager_name: string | null;
  manager_at: Date | null;
  lead_id: string | null;
  lead_name: string | null;
  lead_at: Date | null;
  /** What's been shown so far. Null until its design is signed. */
  build: Build | null;
  /** When anything last happened to it. */
  moved_at: Date | null;
}

const iso = (at: Date) => new Date(at).toISOString();
/** When what each of these built was switched off. It looks only when one of them is live. */
async function switchedOff(db: Db, orgId: string, rows: readonly Row[]) {
  const live = rows.find((row) => row.kind !== "retire" && row.design_id && agreedTo(row, "live"));
  const systems = live ? (await inventory(db).load(orgId, live.rules_version)).systems : [];
  return (row: Row): { retiredOn?: string } => {
    const system = systems.find(
      ({ code, design }) => row.design_id && (code === row.design_id || design === row.design_id),
    );
    return row.kind !== "retire" && system?.lifecycle === "retired" && system.endOfLife
      ? { retiredOn: system.endOfLife }
      : {};
  };
}
const summary = (row: Row, worker: Worker): WorkRequestSummary => ({
  ...{ id: row.id, kind: row.kind, words: row.words, status: row.status, result: row.result },
  title: row.title,
  ...{ by: row.asked_by_name, at: iso(row.asked_at), own: row.asked_by === worker.id },
  sponsor: row.sponsor_name,
  size: row.page.path?.size ?? null,
  backs: row.sponsor_id === worker.id,
  waits: waitsOn(row, worker),
  asks: asksOf(row, worker),
  case: row.case_status && {
    status: row.case_status,
    writer: caseLeft(row, worker.features.includes("analyst")) ? null : row.writer_name,
    writes: row.writer_id === worker.id,
    analysts: worker.features.includes("analyst"),
    ...{ takes: couldTake(row, worker), drafting: row.case_draft === "waiting" },
    returned: row.case_returned === true,
  },
  trail: trailOf(
    row,
    {
      approvals: row.approvals,
      analysts: worker.features.includes("analyst"),
      designs: worker.features.includes("architecture-team"),
      projects: managesProjects(row, worker),
      builds: worker.features.includes("delivery-lead") || row.lead_id !== null,
    },
    worker.name,
  ),
  designs: couldDesign(row, worker),
  takes: couldManage(row, worker) ? "project" : couldBuild(row, worker) ? "build" : null,
});
export const agreedTo = ({ approvals }: Row, step: ApprovalStep) =>
  approvals.some((each) => each.step === step && each.agreed);
/** Solution architects pick up what's paid for. */
export const couldDesign = (row: Row, worker: Worker): boolean =>
  agreedTo(row, managesProjects(row, worker) ? "release" : "money") &&
  row.architect_id === null &&
  can(worker.roles, "designs.submit") &&
  worker.features.includes("architecture-team");
/**
 * What this person can write down now, or put right. The case's writer and its sponsor have the first
 * two, the project manager the next three, and the last are the sponsor's and the delivery lead's own.
 */
export function couldRecord(row: Row, worker: Worker): ApprovalStep | null {
  if (row.case_status !== "signed") return null;
  const [sponsors, leads] = [row.sponsor_id === worker.id, row.lead_id === worker.id];
  const turn = buildTurn(row);
  if (turn === "benefits") return sponsors && benefitsAreDue(row) ? "benefits" : null;
  if (turn === "live" && leads) return "live";
  if (turn === "results" || turn === "live") return sponsors ? "results" : null;
  if (row.build || row.architect_id !== null) return null;
  if (row.manager_id !== null) {
    if (row.manager_id !== worker.id) return null;
    return !agreedTo(row, "team") ? "team" : agreedTo(row, "plan") ? "release" : "plan";
  }
  if (row.writer_id !== worker.id && !sponsors) return null;
  return agreedTo(row, "board") ? "money" : "board";
}
/** Its writer has them from the start, and the architect once they've picked it up. */
export const editsThem = (row: Row, worker: Worker): boolean =>
  row.finished_at === null && (row.writer_id === worker.id || row.architect_id === worker.id);
const waitsOn = (row: Row, worker: Worker): boolean =>
  row.case_status === "open"
    ? row.writer_id === worker.id && asksOf(row, worker) !== "them"
    : row.case_status === "signed"
      ? afterSigning(row, worker)
      : (row.status === "sent" || row.case_status === "sent") &&
        row.sponsor_id === worker.id &&
        // They've asked something, so it's with whoever raised it. They can still decide.
        asksOf(row, worker) !== "them";
/** The approvals to write down, the requirements to finish, the design to start, then the build. */
const afterSigning = (row: Row, worker: Worker): boolean =>
  row.build !== null
    ? buildWaits(row, worker)
    : row.architect_id === null
      ? !row.approvals.some(({ agreed }) => !agreed) &&
        (row.manager_id === null
          ? row.writer_id === worker.id && !agreedTo(row, "money")
          : row.manager_id === worker.id && !agreedTo(row, "release"))
      : asksOf(row, worker) !== "them" &&
        ((row.finished_at === null && row.writer_id === worker.id) ||
          // A design a reviewer sent back is theirs to change.
          ((row.design_id === null || row.design_status === "sent-back") &&
            row.architect_id === worker.id));
const buildWaits = (row: Row, worker: Worker): boolean => {
  switch (buildTurn(row)) {
    case "change":
      // Once it's answered and the design doesn't cover it, the architect has a new version to send.
      return (
        row.lead_id !== worker.id &&
        (row.architect_id === worker.id ||
          (signs(worker) && row.build?.changes.some(({ answer }) => !answer) === true))
      );
    case "build":
    case "live":
      return row.lead_id === worker.id;
    case "confirm":
      return signs(worker);
    case "results":
      return row.sponsor_id === worker.id;
    case "benefits":
      return row.sponsor_id === worker.id && benefitsAreDue(row);
    default:
      return false;
  }
};
/**
 * Who asks and who answers: the sponsor asks whoever raised it, then the case's writer does. The
 * architect asks the writer. So only a message from the one who asks waits on anyone.
 */
export const talkOf = (row: Row): [asker: string, answers: string] | null => {
  const pair: [string | null, string | null] =
    row.status === "sent"
      ? [row.sponsor_id, row.asked_by]
      : row.case_status === "open"
        ? [row.writer_id, row.asked_by]
        : row.architect_id && row.finished_at === null
          ? [row.architect_id, row.writer_id]
          : [null, null];
  return pair[0] && pair[1] && pair[0] !== pair[1] ? [pair[0], pair[1]] : null;
};
const asksOf = (row: Row, worker: Worker): WorkRequestSummary["asks"] => {
  const pair = talkOf(row);
  if (!pair || row.last_note_by !== pair[0]) return null;
  return pair[1] === worker.id ? "you" : "them";
};
/** Whoever asked follows the case, and reads it once it's signed. */
const readsCase = (row: Row, worker: Worker): boolean =>
  row.case_status !== null &&
  (row.sponsor_id === worker.id ||
    row.writer_id === worker.id ||
    row.architect_id === worker.id ||
    row.manager_id === worker.id ||
    row.lead_id === worker.id ||
    couldManage(row, worker) ||
    couldBuild(row, worker) ||
    (row.design_id !== null && signs(worker)) ||
    couldTake(row, worker) ||
    couldDesign(row, worker) ||
    can(worker.roles, "audit.read") ||
    (row.case_status === "signed" && row.asked_by === worker.id));
const whole = (
  row: Row,
  worker: Worker,
  { talk, notes, joined }: Pick<WorkRequest, "talk" | "notes" | "joined">,
): WorkRequest => ({
  ...summary(row, worker),
  ...{ talk, namedSponsor: row.named_sponsor },
  ...{ answers: row.answers, page: row.page, rulesVersion: row.rules_version },
  ...{ costs: row.worth && costsOf(row.worth), facts: row.facts ?? [] },
  ...{ notes, joined, joinedTo: row.joined_to },
  ...caseOf(row, worker),
  advice: row.sponsor_id === worker.id ? row.advice : null,
  advising: row.sponsor_id === worker.id && row.advice_status === "waiting",
  decided: row.decided_at ? { at: iso(row.decided_at), reasons: row.reasons ?? "" } : null,
});

const caseOf = (row: Row, worker: Worker) => {
  const page = readsCase(row, worker) ? (row.case_page ?? blankCase(row.words)) : null;
  return {
    casePage: page,
    caseNeeds: page && row.case_status === "open" ? missingFrom(page) : [],
    caseFailed: row.case_draft === "failed" && row.case_page === null,
    caseSignedAt: row.case_signed_at && iso(row.case_signed_at),
    ...afterCase(row, worker, page !== null),
  };
};

/** They start with what the request already says. */
export const requirementsOf = (row: Row): Requirements =>
  row.requirements ?? startingWith(row.answers, row.page);
const afterCase = (row: Row, worker: Worker, reads: boolean) => {
  const now = reads ? requirementsOf(row) : null;
  const edits = editsThem(row, worker);
  const own = row.architect_id === worker.id;
  return {
    approvals: row.approvals,
    records: couldRecord(row, worker),
    requirements: now,
    requirementsNeed: now && row.finished_at === null ? missingIn(now) : [],
    requirementsDoneAt: row.finished_at && iso(row.finished_at),
    ...{ editsRequirements: edits, finishes: edits && row.architect_id !== null },
    ...{ architect: row.architect_name, designing: own },
    ...{ draftId: own ? row.draft_id : null, designId: own ? row.design_id : null },
    delivery: reads ? { ...deliveryOf(row, worker), design: null } : null,
  };
};

/** The job that answers one thing said (request-helper.ts). */
export const REQUEST_TURN = "request-turn";
/** The most one request can go back and forth. */
const MAX_TURNS = 30;
const MAX_NOTES = 50;
/** The job that suggests an answer to the sponsor. Its ref is the request's id. */
export const REQUEST_ADVICE = "request-advice";
/** Everything that says what a request is for. */
const about = ({ title, words }: Pick<Row, "title" | "words">) =>
  [title, words].filter(Boolean).join(". ");

export function requests(db: Db) {
  /**
   * The requests this person may see: their own, those sent to them, those they write a business case
   * for or could, and every one for a lead reviewer.
   */
  const seen = async (from: Db, worker: Worker, id?: string): Promise<Row[]> => {
    const { rows } = await from.query<Row>(
      `SELECT r.*, a.name AS asked_by_name, s.name AS sponsor_name,
              (SELECT n.by_id FROM request_notes n
                WHERE n.request_id = r.id AND n.on_case = (r.status = 'decided')
                ORDER BY n.at DESC LIMIT 1) AS last_note_by,
              c.status AS case_status, c.draft_status AS case_draft, c.page AS case_page,
              c.returned AS case_returned, c.signed_at AS case_signed_at, c.writer_id,
              w.name AS writer_name, q.page AS requirements, q.architect_id, h.name AS architect_name,
              q.picked_at, q.finished_at, q.draft_id, q.design_id, d.status AS design_status,
              d.at AS design_at, y.manager_id, m.name AS manager_name, y.manager_at,
              y.lead_id, e.name AS lead_name, y.lead_at,
              GREATEST(r.asked_at, d.at, (SELECT max(l.at) FROM audit_log l
                WHERE l.org_id = r.org_id AND l.detail ->> 'request' = r.id)) AS moved_at
         FROM requests r JOIN people a ON a.id = r.asked_by LEFT JOIN people s ON s.id = r.sponsor_id
         LEFT JOIN business_cases c ON c.request_id = r.id LEFT JOIN people w ON w.id = c.writer_id
         LEFT JOIN business_requirements q ON q.request_id = r.id
         LEFT JOIN people h ON h.id = q.architect_id
         LEFT JOIN request_delivery y ON y.request_id = r.id
         LEFT JOIN people m ON m.id = y.manager_id LEFT JOIN people e ON e.id = y.lead_id
         LEFT JOIN LATERAL (SELECT v.status, v.updated_at AS at
                              FROM design_reviews v WHERE v.design_id = q.design_id
                             ORDER BY v.design_version DESC LIMIT 1) d ON true
        WHERE r.org_id = $1 AND ($3::text IS NULL OR r.id = $3)
          AND (r.asked_by = $2 OR (r.sponsor_id = $2 AND r.status <> 'withdrawn')
            OR EXISTS (SELECT 1 FROM request_joins j WHERE j.request_id = r.id AND j.person_id = $2)
            OR c.writer_id = $2 OR ($5 AND c.status = 'open' AND c.writer_id IS NULL)
            OR y.manager_id = $2 OR y.lead_id = $2 OR ($7 AND q.design_id IS NOT NULL)
            OR ($8 AND d.status = 'signed' AND y.lead_id IS NULL)
            OR q.architect_id = $2 OR ($6 AND q.architect_id IS NULL AND (
                 SELECT p.agreed FROM request_approvals p WHERE p.request_id = r.id AND p.step = 'money'
                  ORDER BY p.id DESC LIMIT 1))
            OR ($4 AND r.status NOT IN ('open', 'withdrawn')))
        ORDER BY r.asked_at DESC, r.id DESC`,
      [
        ...[worker.orgId, worker.id, id ?? null, can(worker.roles, "audit.read")],
        can(worker.roles, "cases.queue"),
        (can(worker.roles, "designs.submit") && worker.features.includes("architecture-team")) ||
          can(worker.roles, "projects.run"),
        signs(worker),
        can(worker.roles, "builds.run"),
      ],
    );
    if (!rows.length) return [];
    const { rows: given } = await from.query<Omit<Approval, "at"> & { request: string; at: Date }>(
      `SELECT DISTINCT ON (a.request_id, a.step) a.request_id AS request, a.step, a.agreed, a.who,
              a.note, p.name AS by, a.at
         FROM request_approvals a JOIN people p ON p.id = a.by_id
        WHERE a.request_id = ANY($1::text[]) ORDER BY a.request_id, a.step, a.id DESC`,
      [rows.map((row) => row.id)],
    );
    const builds = await buildsOf(from, worker.orgId, rows);
    return rows.map((row) => ({
      ...row,
      build: builds.get(row.id) ?? null,
      approvals: given
        .filter(({ request }) => request === row.id)
        .map(({ step, agreed, who, note, by, at }) => ({
          ...{ step, agreed, who, note, by, at: iso(at) },
        })),
    }));
  };
  const audit = (tx: Db, worker: Worker, action: string, detail: object) =>
    tx.query(
      "INSERT INTO audit_log (actor_id, org_id, action, detail) VALUES ($1, $2, $3, $4::jsonb)",
      [worker.id, worker.orgId, action, JSON.stringify(detail)],
    );
  /** Saves something they said, and queues the desk's answer. */
  async function ask(tx: Db, worker: Worker, id: string, said: string): Promise<void> {
    const { rows } = await tx.query<{ id: string }>(
      "INSERT INTO request_turns (request_id, org_id, said) VALUES ($1, $2, $3) RETURNING id",
      [id, worker.orgId, secret(said)],
    );
    await enqueue(tx, { orgId: worker.orgId, kind: REQUEST_TURN, ref: rows[0]?.id ?? "" });
  }
  /** Saves what's known now, and works the page out again from it. */
  async function keep(
    tx: Db,
    worker: Worker,
    row: Row,
    now: Pick<Row, "kind" | "title" | "named_sponsor" | "answers" | "worth" | "facts" | "picks">,
  ): Promise<void> {
    // Another kind can ask for other things, so what it doesn't ask for goes.
    const answers = Object.fromEntries(
      Object.entries(now.answers).filter(([key]) => ASKS[now.kind].includes(key as keyof Answers)),
    );
    const asked = { words: about({ title: now.title, words: row.words }), kind: now.kind };
    const page = await look(tx, worker.orgId, row.rules_version, asked, answers, now.picks);
    await tx.query(
      `UPDATE requests SET kind = $2, title = $3, named_sponsor = $4, answers = $5::jsonb, page = $6,
              worth = $7, picks = $8, facts = $9
        WHERE id = $1`,
      [
        ...[row.id, now.kind, secret(now.title), now.named_sponsor],
        ...[JSON.stringify(answers), secretJson(page)],
        ...[secretJson(now.worth ?? undefined), secretJson(now.picks ?? undefined)],
        secretJson(now.facts ?? undefined),
      ],
    );
  }
  /** One request, held until this change is saved. */
  async function take(tx: Db, worker: Worker, id: string, status: RequestStatus): Promise<Row> {
    await tx.query("SELECT 1 FROM requests WHERE id = $1 AND org_id = $2 FOR UPDATE", [
      id,
      worker.orgId,
    ]);
    const [row] = await seen(tx, worker, id);
    if (!row) throw new DesignRefused("missing", "No such request.");
    if (row.status !== status) throw new DesignRefused("decided", "This request has moved on.");
    return row;
  }
  /** The same, for whoever's request it is. */
  async function takeOwn(tx: Db, worker: Worker, id: string): Promise<Row> {
    const row = await take(tx, worker, id, "open");
    if (row.asked_by !== worker.id)
      throw new DesignRefused("not-yours", "This isn't your request.");
    return row;
  }

  /** The latest requests in this organisation that have left their author. */
  async function pastOf(from: Db, orgId: string): Promise<Known["past"]> {
    const { rows } = await from.query<Row>(
      `SELECT r.*, a.name AS asked_by_name FROM requests r JOIN people a ON a.id = r.asked_by
        WHERE r.org_id = $1 AND r.status IN ('sent', 'reused', 'decided') ORDER BY r.asked_at DESC, r.id DESC LIMIT 500`,
      [orgId],
    );
    return rows.map((row) => ({
      ...{ id: row.id, kind: row.kind, words: about(row) },
      ...{ by: row.asked_by_name, at: iso(row.asked_at) },
      outcome: row.result ?? (row.status === "reused" ? "reused" : "waiting"),
    }));
  }

  /**
   * Checks a request against one version of the rules, the systems that came with it, and what was
   * asked for before.
   */
  async function look(
    from: Db,
    orgId: string,
    version: number,
    asked: { words: string; kind: Kind },
    answers: Answers,
    picks: readonly Picked[] | null = null,
  ) {
    return earlyCheck(asked, answers, await knownTo(from, orgId, version), picks);
  }
  async function knownTo(from: Db, orgId: string, version: number): Promise<Known> {
    const [found, list, pages, past] = await Promise.all([
      rules(from).version(orgId, version),
      inventory(from).load(orgId, version),
      rules(from).pages(orgId, version),
      pastOf(from, orgId),
    ]);
    return { systems: list.systems, pages: pages ?? [], rules: found?.rules ?? [], past };
  }

  /** Queues a suggested answer for the sponsor, from what's on the request now. */
  async function advise(tx: Db, worker: Worker, id: string): Promise<void> {
    await tx.query("UPDATE requests SET advice_status = 'waiting' WHERE id = $1", [id]);
    await enqueue(tx, { orgId: worker.orgId, kind: REQUEST_ADVICE, ref: id });
  }

  return {
    ...cases({ db, take, audit }),
    ...requirements({ db, take, audit }),
    ...delivery({ db, take, audit }),
    async list(worker: Worker): Promise<WorkRequestSummary[]> {
      const rows = await seen(db, worker);
      const off = await switchedOff(db, worker.orgId, rows);
      return rows.map((row) => ({ ...summary(row, worker), ...off(row) }));
    },
    /** One request as it's saved, or null when this person can't see it. */
    row: async (worker: Worker, id: string): Promise<Row | null> =>
      (await seen(db, worker, id))[0] ?? null,

    async open(worker: Worker, id: string): Promise<WorkRequest | null> {
      const [row] = await seen(db, worker, id);
      if (!row) return null;
      const [talk, notes, joined] = await Promise.all([
        row.asked_by === worker.id
          ? db.query<RequestTurn>(
              `SELECT id, said, reply, asks, status, problem FROM request_turns
                WHERE request_id = $1 ORDER BY asked_at, id`,
              [id],
            )
          : { rows: [] },
        db.query<Omit<RequestNote, "own" | "at"> & { by_id: string; at: Date }>(
          `SELECT n.id, n.by_id, p.name AS by, n.words, n.at, n.on_case AS "onCase"
             FROM request_notes n JOIN people p ON p.id = n.by_id
            WHERE n.request_id = $1 ORDER BY n.at, n.id`,
          [id],
        ),
        db.query<{ name: string }>(
          `SELECT p.name FROM request_joins j JOIN people p ON p.id = j.person_id
            WHERE j.request_id = $1 ORDER BY j.at, p.name`,
          [id],
        ),
      ]);
      const request = whole(row, worker, {
        talk: talk.rows,
        notes: notes.rows.map(({ by_id, at, ...each }) => ({
          ...{ ...each, own: by_id === worker.id, at: iso(at) },
        })),
        joined: joined.rows.map(({ name }) => name),
      });
      if (request.delivery && row.build) {
        request.delivery.design = await delivery({ db, take, audit }).signedDesign(
          worker.orgId,
          row.design_id,
        );
      }
      return { ...request, ...(await switchedOff(db, worker.orgId, [row]))(row) };
    },

    /** What could fit this request, for the desk to pick from before it asks anything. */
    async couldFit(worker: Worker, id: string): Promise<CouldFit[]> {
      const [row] = await seen(db, worker, id);
      return row ? couldFit(about(row), await knownTo(db, worker.orgId, row.rules_version)) : [];
    },

    /** Starts one from their words. With `talks`, the desk answers them. */
    async start(worker: Worker, words: string, talks: boolean): Promise<string> {
      const asked = { words, kind: guessKind(words) };
      const version = (await rules(db).inUse(worker.orgId))?.version.version;
      if (!version) {
        throw new DesignRefused("not-ready", "There are no published rules to check it against.");
      }
      const page = await look(db, worker.orgId, version, asked, {});
      return db.transaction(async (tx) => {
        const { rows } = await tx.query<{ id: string }>(
          `INSERT INTO requests (org_id, rules_version, kind, words, page, asked_by)
           VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
          [worker.orgId, version, asked.kind, secret(asked.words), secretJson(page), worker.id],
        );
        const id = rows[0]?.id ?? "";
        await audit(tx, worker, "request.check", { request: id });
        if (talks) await ask(tx, worker, id, words);
        return id;
      });
    },

    async answer(worker: Worker, id: string, answers: Answers): Promise<void> {
      await db.transaction(async (tx) => {
        const row = await takeOwn(tx, worker, id);
        if (Object.keys(answers).some((key) => !ASKS[row.kind].includes(key as keyof Answers))) {
          throw new DesignRefused("wrong", "That isn't asked for this kind of request.");
        }
        await keep(tx, worker, row, { ...row, answers: { ...row.answers, ...answers } });
      });
    },

    /** Something more they said to the desk. */
    async say(worker: Worker, id: string, said: string): Promise<void> {
      await db.transaction(async (tx) => {
        await takeOwn(tx, worker, id);
        const { rows } = await tx.query<{ all: number; waiting: number }>(
          `SELECT count(*)::int AS all, count(*) FILTER (WHERE status = 'waiting')::int AS waiting
             FROM request_turns WHERE request_id = $1`,
          [id],
        );
        if (rows[0]?.waiting) throw new DesignRefused("not-ready", "The desk is still answering.");
        if ((rows[0]?.all ?? 0) >= MAX_TURNS) {
          throw new DesignRefused("too-many", "That's as long as one request can go on.");
        }
        await ask(tx, worker, id, said);
      });
    },

    /**
     * Keeps what the desk made of it, in the engine's own transaction. False when the request has
     * moved on, and then nothing changes.
     */
    async heard(
      worker: Worker,
      id: string,
      got: {
        kind: Kind;
        title: string;
        sponsor: string | null;
        answers: Answers;
        worth: Worth | null;
        facts: string[] | null;
        picks: Picked[];
      },
    ): Promise<boolean> {
      await db.query("SELECT 1 FROM requests WHERE id = $1 AND org_id = $2 FOR UPDATE", [
        id,
        worker.orgId,
      ]);
      const [row] = await seen(db, worker, id);
      if (row?.status !== "open" || row.asked_by !== worker.id) return false;
      await keep(db, worker, row, {
        ...{ kind: got.kind, title: got.title },
        named_sponsor: got.sponsor ?? row.named_sponsor,
        answers: { ...row.answers, ...got.answers },
        ...{ worth: got.worth ?? row.worth, facts: got.facts ?? row.facts, picks: got.picks },
      });
      return true;
    },

    /** Everyone who can back this person's request. */
    async sponsors(worker: Worker): Promise<{ id: string; name: string }[]> {
      const { rows } = await db.query<{ id: string; name: string }>(
        `SELECT p.id, p.name FROM people p JOIN person_roles r ON r.person_id = p.id
          WHERE r.org_id = $1 AND r.role = ANY($2) AND p.id <> $3
          GROUP BY p.id ORDER BY p.name, p.id`,
        [worker.orgId, CAN["requests.back"], worker.id],
      );
      return rows;
    },

    /** With `advises`, the desk suggests an answer to them. */
    async send(worker: Worker, id: string, sponsor: string, advises = false): Promise<void> {
      if (!(await this.sponsors(worker)).some((each) => each.id === sponsor)) {
        throw new DesignRefused("wrong", "Pick someone who can back it.");
      }
      await db.transaction(async (tx) => {
        const row = await takeOwn(tx, worker, id);
        if (!row.page.path) throw new DesignRefused("not-ready", "Answer the questions first.");
        // Looked up again, so the sponsor sees how the earlier ones stand now.
        const asked = { words: about(row), kind: row.kind };
        const page = await look(tx, worker.orgId, row.rules_version, asked, row.answers, row.picks);
        await tx.query(
          "UPDATE requests SET status = 'sent', sponsor_id = $2, page = $3 WHERE id = $1",
          [id, sponsor, secretJson(page)],
        );
        await audit(tx, worker, "request.send", { request: id, sponsor });
        await emails(tx).requestSent(worker.orgId, id, sponsor, worker.id);
        if (advises) await advise(tx, worker, id);
      });
    },

    /** They'll use what's already there, so it goes no further. */
    async reuse(worker: Worker, id: string): Promise<void> {
      await db.transaction(async (tx) => {
        await takeOwn(tx, worker, id);
        await tx.query("UPDATE requests SET status = 'reused' WHERE id = $1", [id]);
        await audit(tx, worker, "request.reuse", { request: id });
      });
    },

    /**
     * They need the same thing as someone who has already asked, so theirs closes and they follow that
     * one. Only a request on their own page that's still going can be joined.
     */
    async join(worker: Worker, id: string, other: string): Promise<void> {
      await db.transaction(async (tx) => {
        const row = await takeOwn(tx, worker, id);
        const { rows } = await tx.query<{ asked_by: string; sponsor_id: string }>(
          `SELECT asked_by, sponsor_id FROM requests WHERE id = $1 AND org_id = $2
              AND (status = 'sent' OR result = 'go-ahead') FOR UPDATE`,
          [other, worker.orgId],
        );
        const to = row.page.duplicates.some((each) => each.id === other) ? rows[0] : undefined;
        if (!to) throw new DesignRefused("wrong", "That request can't be joined now.");
        if (to.asked_by === worker.id || to.sponsor_id === worker.id) {
          throw new DesignRefused("wrong", "You're already on that request.");
        }
        await tx.query("INSERT INTO request_joins (request_id, person_id) VALUES ($1, $2)", [
          other,
          worker.id,
        ]);
        await tx.query("UPDATE requests SET status = 'joined', joined_to = $2 WHERE id = $1", [
          id,
          other,
        ]);
        await audit(tx, worker, "request.join", { request: id, joined: other });
        await emails(tx).requestJoined(worker.orgId, other, to.asked_by, worker.id);
      });
    },

    /** They take it back, any time before it's decided. */
    async withdraw(worker: Worker, id: string): Promise<void> {
      await db.transaction(async (tx) => {
        const [seenNow] = await seen(tx, worker, id);
        const row = await take(tx, worker, id, seenNow?.status === "sent" ? "sent" : "open");
        if (row.asked_by !== worker.id) {
          throw new DesignRefused("not-yours", "This isn't your request.");
        }
        const { rows } = await tx.query<{ person_id: string }>(
          "SELECT person_id FROM request_joins WHERE request_id = $1",
          [id],
        );
        await tx.query("UPDATE requests SET status = 'withdrawn' WHERE id = $1", [id]);
        await audit(tx, worker, "request.withdraw", { request: id });
        const told = [row.sponsor_id, ...rows.map((each) => each.person_id)];
        await emails(tx).requestWithdrawn(
          worker.orgId,
          id,
          told.flatMap((each) => each ?? []),
          worker.id,
        );
      });
    },

    /**
     * The sponsor asks something, or whoever's request it is answers. An answer changes the suggestion.
     * Once it's backed, it's between them and whoever writes the business case, and then between that
     * writer and the solution architect.
     */
    async note(worker: Worker, id: string, words: string, advises: boolean): Promise<void> {
      await db.transaction(async (tx) => {
        const [now] = await seen(tx, worker, id);
        const onCase = now?.status === "decided" && talkOf(now) !== null;
        const row = await take(tx, worker, id, onCase ? "decided" : "sent");
        const pair = talkOf(row);
        const other = pair?.includes(worker.id) ? pair.find((each) => each !== worker.id) : null;
        if (!other) {
          throw new DesignRefused("not-yours", "Only the two of them can write here.");
        }
        const { rows } = await tx.query<{ n: number }>(
          "SELECT count(*)::int AS n FROM request_notes WHERE request_id = $1",
          [id],
        );
        if ((rows[0]?.n ?? 0) >= MAX_NOTES) {
          throw new DesignRefused("too-many", "That's as many messages as one request can have.");
        }
        await tx.query(
          `INSERT INTO request_notes (request_id, org_id, by_id, words, on_case)
           VALUES ($1, $2, $3, $4, $5)`,
          [id, worker.orgId, worker.id, secret(words), onCase],
        );
        await emails(tx).requestMessage(worker.orgId, id, other, worker.id);
        if (advises && !onCase && worker.id === row.asked_by) await advise(tx, worker, id);
      });
    },

    /**
     * The sponsor's answer. Only the one it was sent to can give it. Backing it opens its business
     * case, which the desk drafts with `drafts`.
     */
    async decide(
      worker: Worker,
      id: string,
      by: { result: RequestResult; reasons: string },
      drafts = false,
    ): Promise<void> {
      await db.transaction(async (tx) => {
        const row = await take(tx, worker, id, "sent");
        if (row.sponsor_id !== worker.id) {
          throw new DesignRefused("not-yours", "This was sent to someone else.");
        }
        const { rows: noted } = await tx.query<{ by: string; words: string; at: Date }>(
          `SELECT p.name AS by, n.words, n.at FROM request_notes n JOIN people p ON p.id = n.by_id
            WHERE n.request_id = $1 ORDER BY n.at, n.id`,
          [id],
        );
        const { rows: joiners } = await tx.query<{ person_id: string }>(
          "SELECT person_id FROM request_joins WHERE request_id = $1",
          [id],
        );
        const at = new Date().toISOString();
        const issued = JSON.stringify({
          ...{
            id,
            kind: row.kind,
            title: row.title,
            words: row.words,
            answers: row.answers,
            facts: row.facts ?? [],
            costs: row.worth && costsOf(row.worth),
            rulesVersion: row.rules_version,
          },
          // What they were shown, so it's clear later what the answer rested on.
          ...{ suggested: row.advice, notes: noted.map((each) => ({ ...each, at: iso(each.at) })) },
          ...{ askedBy: { id: row.asked_by, name: row.asked_by_name }, page: row.page },
          ...{ result: by.result, reasons: by.reasons },
          sponsor: { id: worker.id, name: worker.name },
          at,
        });
        await tx.query(
          `UPDATE requests SET status = 'decided', result = $2, reasons = $3, decided_at = $4,
                  issued = $5, sha256 = $6 WHERE id = $1`,
          [id, by.result, secret(by.reasons), at, secret(issued), sha256(issued)],
        );
        await audit(tx, worker, "request.decide", {
          ...{ request: id, result: by.result, sha256: sha256(issued) },
        });
        if (by.result === "go-ahead") await openCase(tx, worker, id, drafts);
        await emails(tx).requestDecided(
          worker.orgId,
          id,
          [row.asked_by, ...joiners.map((each) => each.person_id)],
          ...([by.result, worker.id] as const),
        );
      });
    },
  };
}

import { verdictsIn } from "@arch-desk/architecture";
import { designSections } from "@arch-desk/checks";
import { z } from "zod";
import { accountable } from "./accountable.ts";
import type { ApprovalStep } from "./approvals.ts";
import type { Db } from "./db.ts";
import { DesignRefused, designs } from "./designs.ts";
import { rules } from "./rules.ts";
import { emails } from "./emails.ts";
import { type ConditionView, followUp } from "./follow-up.ts";
import { linesOf } from "./requirements.ts";
import { requests, type RequestStatus, type Row } from "./requests.ts";
import { can, type Role, signs, type Worker } from "./roles.ts";
import { secret } from "./vault.ts";
import { today } from "./today.ts";
import { Words } from "./work.ts";

// From the money to a live system (docs/requests.md 6): the project manager gets it ready, the
// delivery lead builds the signed design and shows each condition is met, a reviewer confirms it, the
// sponsor accepts the results, and it goes live. Six months on, the sponsor says whether it worked.
// arch-desk only keeps track. It releases no money and runs no build.

/** When the sponsor is asked whether it delivered what the case promised. */
export const BENEFITS_MONTHS = 6;

export const ChangeSchema = z.strictObject({ words: Words(2000) });
export const AnswerChangeSchema = z.strictObject({ covered: z.boolean(), answer: Words(2000) });
export const LinkSchema = z.union([
  z.strictObject({ section: Words(300) }),
  z.strictObject({ test: Words(1000), passed: z.boolean() }),
]);

export interface DeliveryChange {
  id: string;
  words: string;
  by: string;
  at: string;
  /** Null until the architect or a reviewer has answered. */
  answer: { covered: boolean; words: string; by: string; at: string } | null;
}
/** One thing the design must do, where the design does it, and what shows it. */
export interface Must {
  n: number;
  text: string;
  section: string | null;
  test: string | null;
  passed: boolean | null;
  /** When its test was last changed. */
  testedAt: string | null;
}
/** What a build has so far. Only a signed design has one. */
export interface Build {
  conditions: ConditionView[];
  changes: DeliveryChange[];
  musts: Must[];
}

export interface DeliveryView {
  manager: string | null;
  lead: string | null;
  /** What this person could pick up. */
  takes: "project" | "build" | null;
  leads: boolean;
  /** This person can say which part of the design meets each must-have. */
  links: boolean;
  /** This person can answer a change. */
  answers: boolean;
  design: {
    id: string;
    name: string;
    version: number;
    decision: string;
    sections: string[];
  } | null;
  build: Build | null;
  /** What has to happen before it can go live. */
  left: string[];
  liveAt: string | null;
  /** The day the sponsor is asked about the benefits. */
  benefitsOn: string | null;
}

export const agreedOn = ({ approvals }: Row, step: ApprovalStep) =>
  approvals.find((each) => each.step === step && each.agreed)?.at ?? null;
/** Nothing is checked after a system is switched off: accepting the results said it was done. */
export const benefitsOn = (row: Row): string | null => {
  const live = agreedOn(row, "live");
  if (!live || row.kind === "retire") return null;
  const on = new Date(live);
  const day = on.getUTCDate();
  on.setUTCMonth(on.getUTCMonth() + BENEFITS_MONTHS);
  // 31 August and six months is the end of February, not the start of March.
  if (on.getUTCDate() !== day) on.setUTCDate(0);
  return on.toISOString().slice(0, 10);
};

/** Whether a condition has something that shows it's met, and nobody has asked for more. */
const isShown = ({ done, evidence }: ConditionView) =>
  done !== null || evidence.at(-1)?.kind === "evidence";

/** When the design that's being built was signed. A newer version starts the checks again. */
const signedAt = (row: Row) => (row.design_at ? new Date(row.design_at).toISOString() : "");
const answerOn = (row: Row) => {
  const said = row.approvals.find(({ step }) => step === "results");
  return said && said.at >= signedAt(row) ? said : undefined;
};
/** The sponsor accepted what the tests show, for the design as it is now. */
const accepted = (row: Row) => answerOn(row)?.agreed === true;
/** Unanswered, or the design doesn't cover it and nobody has signed a newer one. */
const holdsUp = (row: Row, { answer }: DeliveryChange) =>
  !answer || (!answer.covered && answer.at > signedAt(row));

/** Whose turn it is once the design is signed, or null before that and once it's all done. */
export type BuildTurn = "take" | "change" | "build" | "confirm" | "results" | "live" | "benefits";
export function buildTurn(row: Row): BuildTurn | null {
  if (!row.build) return null;
  if (agreedOn(row, "live")) {
    return row.kind === "retire" || row.approvals.some(({ step }) => step === "benefits")
      ? null
      : "benefits";
  }
  if (!row.lead_id) return "take";
  const { conditions, changes, musts } = row.build;
  if (changes.some((each) => holdsUp(row, each))) return "change";
  if (!conditions.every(isShown) || !musts.every(({ passed }) => passed)) return "build";
  if (conditions.some(({ done }) => !done)) return "confirm";
  const said = answerOn(row);
  if (!said) return "results";
  if (said.agreed) return "live";
  // They said no, so it goes back to the build until a test changes.
  return musts.some(({ testedAt }) => testedAt !== null && testedAt > said.at)
    ? "results"
    : "build";
}
export const benefitsAreDue = (row: Row): boolean => {
  const on = benefitsOn(row);
  return on !== null && on <= today();
};

const count = (n: number, noun: string) => `${String(n)} ${noun}${n === 1 ? "" : "s"}`;
/** What's left before it can go live, in words. */
function leftIn(row: Row): string[] {
  const { build } = row;
  if (!build || agreedOn(row, "live")) return [];
  const { conditions, changes, musts } = build;
  const [unshown, unconfirmed] = [
    conditions.filter((each) => !isShown(each)).length,
    conditions.filter((each) => isShown(each) && !each.done).length,
  ];
  const untested = musts.filter(({ passed }) => !passed).length;
  return [
    changes.some(({ answer }) => !answer)
      ? "The architect or a reviewer has to answer a change"
      : changes.some((each) => holdsUp(row, each)) &&
        "The architect has to get a new version signed",
    unshown && `Show how ${count(unshown, "condition")} ${unshown === 1 ? "is" : "are"} met`,
    untested && `Add a passed test for ${count(untested, "must-have")}`,
    unconfirmed && `A reviewer has to confirm ${count(unconfirmed, "condition")}`,
    !accepted(row) && "The sponsor has to accept the test results",
  ].filter((each) => typeof each === "string");
}

/** One an architect picked up while there was no project manager carries on without one. */
export const managesProjects = (row: Row, worker: Worker): boolean =>
  row.manager_id !== null ||
  (worker.features.includes("project-manager") && row.architect_id === null);
/** A project manager picks up what's paid for, before anyone designs it. */
export const couldManage = (row: Row, worker: Worker): boolean =>
  agreedOn(row, "money") !== null &&
  row.manager_id === null &&
  row.architect_id === null &&
  can(worker.roles, "projects.run");
/** A delivery lead picks up what's signed. */
export const couldBuild = (row: Row, worker: Worker): boolean =>
  buildTurn(row) === "take" && can(worker.roles, "builds.run");

export function deliveryOf(row: Row, worker: Worker): Omit<DeliveryView, "design"> {
  return {
    ...{ manager: row.manager_name, lead: row.lead_name },
    takes: couldManage(row, worker) ? "project" : couldBuild(row, worker) ? "build" : null,
    leads: row.lead_id === worker.id,
    links: row.build !== null && row.architect_id === worker.id && !agreedOn(row, "live"),
    answers: mayAnswer(row, worker),
    build: row.build,
    left: leftIn(row),
    liveAt: agreedOn(row, "live"),
    benefitsOn: benefitsOn(row),
  };
}
const mayAnswer = (row: Row, worker: Worker) =>
  row.lead_id !== worker.id && (row.architect_id === worker.id || signs(worker));

/** What each build has so far, by request. Nothing for one whose design isn't signed. */
export async function buildsOf(
  db: Db,
  orgId: string,
  rows: readonly Pick<Row, "id" | "design_id" | "design_status" | "requirements">[],
): Promise<Map<string, Build>> {
  const signed = rows.filter((row) => row.design_id && row.design_status === "signed");
  if (!signed.length) return new Map();
  const ids = signed.map(({ id }) => id);
  const [conditions, changes, links] = await Promise.all([
    followUp(db).conditions(orgId),
    db.query<{
      request_id: string;
      id: string;
      words: string;
      by: string;
      at: Date;
      covered: boolean | null;
      answer: string | null;
      answered_by: string | null;
      answered_at: Date | null;
    }>(
      `SELECT c.request_id, c.id, c.words, p.name AS by, c.at, c.covered, c.answer,
              a.name AS answered_by, c.answered_at
         FROM delivery_changes c JOIN people p ON p.id = c.by_id
         LEFT JOIN people a ON a.id = c.answered_by
        WHERE c.request_id = ANY($1::text[]) ORDER BY c.at, c.id`,
      [ids],
    ),
    db.query<Omit<Must, "text" | "testedAt"> & { request_id: string; tested_at: Date | null }>(
      `SELECT request_id, n, section, test, passed, tested_at FROM requirement_links
        WHERE request_id = ANY($1::text[])`,
      [ids],
    ),
  ]);
  const iso = (at: Date) => new Date(at).toISOString();
  return new Map(
    signed.map((row): [string, Build] => [
      row.id,
      {
        conditions: conditions.filter((each) => each.design.id === row.design_id),
        changes: changes.rows
          .filter((each) => each.request_id === row.id)
          .map(({ id, words, by, at, covered, answer, answered_by, answered_at }) => ({
            ...{ id, words, by, at: iso(at) },
            answer:
              answer && answered_at
                ? {
                    ...{ covered: covered === true, words: answer },
                    ...{ by: answered_by ?? "", at: iso(answered_at) },
                  }
                : null,
          })),
        musts: linesOf(row.requirements?.musts ?? "").map((text, i) => {
          const own = links.rows.find((each) => each.request_id === row.id && each.n === i + 1);
          return {
            ...{ n: i + 1, text, section: own?.section ?? null },
            ...{ test: own?.test ?? null, passed: own?.passed ?? null },
            testedAt: own?.tested_at ? iso(own.tested_at) : null,
          };
        }),
      },
    ]),
  );
}

export interface SignedWords {
  decision: string;
  version: number;
  /** Null once its words have been deleted. */
  text: string | null;
  /** The must-meet rules this design named, met or broke. */
  standards: { id: string; name: string; owner: string }[];
  /** How many more it doesn't clearly answer. Many won't apply. */
  silent: number;
}

/** Everyone with one of these roles, or with this specialty. */
async function having(db: Db, orgId: string, role: Role | "security"): Promise<string[]> {
  const { rows } = await db.query<{ id: string }>(
    role === "security"
      ? "SELECT person_id AS id FROM person_specialties WHERE org_id = $1 AND specialty = $2"
      : "SELECT DISTINCT person_id AS id FROM person_roles WHERE org_id = $1 AND role = $2",
    [orgId, role],
  );
  return rows.map(({ id }) => id);
}
export const peopleWith = having;

/** The design was just signed, so a delivery lead can pick its build up. */
export async function designSigned(db: Db, orgId: string, designId: string, byId: string) {
  const { rows } = await db.query<{ id: string; lead: string | null }>(
    `SELECT q.request_id AS id, d.lead_id AS lead FROM business_requirements q
       LEFT JOIN request_delivery d ON d.request_id = q.request_id
      WHERE q.org_id = $1 AND q.design_id = $2`,
    [orgId, designId],
  );
  if (!rows[0]) return;
  const { id, lead } = rows[0];
  // A newer version of what's being built already. Its new conditions are theirs too.
  if (lead) await ownRest(db, orgId, await followUp(db).conditions(orgId, designId), lead);
  else await emails(db).buildReady(orgId, id, await having(db, orgId, "delivery_lead"), byId);
}
/** The delivery lead answers for every condition nobody else was named for. */
async function ownRest(db: Db, orgId: string, all: readonly ConditionView[], lead: string) {
  for (const { decisionId, n, accountable: owner, done } of all) {
    if (owner ?? done) continue;
    await accountable(db).ownCondition(orgId, decisionId, n, lead, lead);
  }
}

/** A reviewer confirmed a condition, so it may be the sponsor's turn. */
export async function conditionMet(db: Db, worker: Worker, designId: string): Promise<void> {
  const { rows } = await db.query<{ id: string }>(
    `SELECT q.request_id AS id FROM business_requirements q
       JOIN request_delivery d ON d.request_id = q.request_id AND d.lead_id IS NOT NULL
      WHERE q.org_id = $1 AND q.design_id = $2`,
    [worker.orgId, designId],
  );
  // Left out rather than failed: the condition is confirmed either way.
  if (rows[0])
    await requests(db)
      .tellResults(worker, rows[0].id)
      .catch(() => undefined);
}

/** The request this person is building from this design, or null. */
export async function buildFrom(
  db: Db,
  worker: Pick<Worker, "id" | "orgId">,
  designId: string,
): Promise<string | null> {
  const { rows } = await db.query<{ id: string }>(
    `SELECT q.request_id AS id FROM business_requirements q
       JOIN request_delivery d ON d.request_id = q.request_id
      WHERE q.org_id = $1 AND q.design_id = $2 AND d.lead_id = $3`,
    [worker.orgId, designId, worker.id],
  );
  return rows[0]?.id ?? null;
}

export function delivery({
  db,
  take,
  audit,
}: {
  db: Db;
  take: (tx: Db, worker: Worker, id: string, status: RequestStatus) => Promise<Row>;
  audit: (tx: Db, worker: Worker, action: string, detail: object) => Promise<unknown>;
}) {
  const takeBacked = (tx: Db, worker: Worker, id: string) => take(tx, worker, id, "decided");
  /** The build, held until this is saved, for something that can still change. */
  async function building(tx: Db, worker: Worker, id: string) {
    const row = await takeBacked(tx, worker, id);
    if (!row.build || !row.lead_id) {
      throw new DesignRefused("not-ready", "A delivery lead has to pick up the build first.");
    }
    if (agreedOn(row, "live")) {
      throw new DesignRefused("decided", "It's live, so this can't change.");
    }
    return { row, build: row.build, lead: row.lead_id };
  }
  return {
    /** A project manager runs it from here, or a delivery lead builds it. */
    async takeProject(worker: Worker, id: string): Promise<void> {
      await db.transaction(async (tx) => {
        if (!couldManage(await takeBacked(tx, worker, id), worker)) {
          throw new DesignRefused("not-yours", "Someone else is running this one.");
        }
        await tx.query(
          `INSERT INTO request_delivery (request_id, org_id, manager_id, manager_at)
           VALUES ($1, $2, $3, now())
           ON CONFLICT (request_id) DO UPDATE SET manager_id = $3, manager_at = now()`,
          [id, worker.orgId, worker.id],
        );
        await audit(tx, worker, "request.project", { request: id });
      });
    },

    async takeBuild(worker: Worker, id: string): Promise<void> {
      const row = await db.transaction(async (tx) => {
        const row = await takeBacked(tx, worker, id);
        if (!couldBuild(row, worker)) {
          throw new DesignRefused("not-yours", "Someone else is building this one.");
        }
        await tx.query(
          `INSERT INTO request_delivery (request_id, org_id, lead_id, lead_at)
           VALUES ($1, $2, $3, now())
           ON CONFLICT (request_id) DO UPDATE SET lead_id = $3, lead_at = now()`,
          [id, worker.orgId, worker.id],
        );
        await audit(tx, worker, "request.build", { request: id });
        return row;
      });
      await ownRest(db, worker.orgId, row.build?.conditions ?? [], worker.id);
    },

    /** Something isn't as it was signed. The architect and the security reviewers are told. */
    async raiseChange(worker: Worker, id: string, words: string): Promise<void> {
      await db.transaction(async (tx) => {
        const { row, build, lead } = await building(tx, worker, id);
        if (lead !== worker.id) throw new DesignRefused("not-yours", "Its delivery lead says so.");
        if (build.changes.some(({ answer }) => !answer)) {
          throw new DesignRefused("not-ready", "The last change hasn't been answered yet.");
        }
        await tx.query(
          "INSERT INTO delivery_changes (request_id, org_id, words, by_id) VALUES ($1, $2, $3, $4)",
          [id, worker.orgId, secret(words), worker.id],
        );
        await audit(tx, worker, "delivery.change", { request: id });
        const to = [row.architect_id ?? "", ...(await having(tx, worker.orgId, "security"))];
        await emails(tx).buildChanged(worker.orgId, id, to, worker.id);
      });
    },

    async answerChange(
      worker: Worker,
      id: string,
      change: string,
      { covered, answer }: z.infer<typeof AnswerChangeSchema>,
    ): Promise<void> {
      await db.transaction(async (tx) => {
        const { row, lead } = await building(tx, worker, id);
        if (!mayAnswer(row, worker)) {
          throw new DesignRefused("not-yours", "The architect or a reviewer answers this.");
        }
        const { rows } = await tx.query(
          `UPDATE delivery_changes SET covered = $3, answer = $4, answered_by = $5, answered_at = now()
            WHERE id::text = $2 AND request_id = $1 AND answer IS NULL RETURNING id`,
          [id, change, covered, secret(answer), worker.id],
        );
        if (!rows.length) throw new DesignRefused("decided", "Someone has already answered it.");
        await audit(tx, worker, "delivery.answer", { request: id, covered });
        await emails(tx).buildAnswered(worker.orgId, id, lead, worker.id);
      });
    },

    /** Which part of the design meets a must-have, or the test that shows it. */
    async link(
      worker: Worker,
      id: string,
      n: number,
      given: z.infer<typeof LinkSchema>,
    ): Promise<void> {
      await db.transaction(async (tx) => {
        const row = await takeBacked(tx, worker, id);
        if (!row.build || agreedOn(row, "live")) {
          throw new DesignRefused("not-ready", "This can't change now.");
        }
        if (!row.build.musts.some((each) => each.n === n)) {
          throw new DesignRefused("missing", "No such requirement.");
        }
        const mine = "section" in given ? row.architect_id : row.lead_id;
        if (mine !== worker.id) {
          throw new DesignRefused(
            "not-yours",
            "section" in given ? "The architect says this." : "The delivery lead says this.",
          );
        }
        // What was accepted has to stay what's there.
        if ("test" in given && accepted(row)) {
          throw new DesignRefused("decided", "The results have been accepted, so they're fixed.");
        }
        const [what, by] = "section" in given ? ["section", "section_by"] : ["test", "test_by"];
        await tx.query(
          `INSERT INTO requirement_links (request_id, n, org_id, ${what}, ${by}, passed, tested_at)
           VALUES ($1, $2, $3, $4, $5, $6, CASE WHEN $6::boolean IS NULL THEN NULL ELSE now() END)
           ON CONFLICT (request_id, n) DO UPDATE SET ${what} = $4, ${by} = $5, at = now(),
             passed = COALESCE($6, requirement_links.passed),
             tested_at = CASE WHEN $6::boolean IS NULL THEN requirement_links.tested_at ELSE now() END`,
          [
            ...[id, n, worker.orgId, secret("section" in given ? given.section : given.test)],
            ...[worker.id, "test" in given ? given.passed : null],
          ],
        );
        await audit(tx, worker, "requirement.link", { request: id, requirement: n, what });
      });
      await this.tellResults(worker, id);
    },

    /** Tells the sponsor once there's nothing left but their yes. */
    async tellResults(worker: Worker, id: string): Promise<void> {
      await db.transaction(async (tx) => {
        const row = await takeBacked(tx, worker, id);
        if (buildTurn(row) === "results" && row.sponsor_id) {
          const times = await tx.query(
            "SELECT 1 FROM request_approvals WHERE request_id = $1 AND step = 'results'",
            [id],
          );
          await emails(tx).resultsReady(worker.orgId, id, row.sponsor_id, {
            by: worker.id,
            round: times.rows.length,
          });
        }
      });
    },

    /** What the build pack has of the signed design: its words, and the standards it was held to. */
    async signedWords(orgId: string, designId: string): Promise<SignedWords | null> {
      const store = designs(db);
      const [found] = await store.decisions(orgId, { system: designId, statuses: ["signed"] });
      if (!found) return null;
      const { record } = found;
      const at = await store.version(orgId, designId, record.versions.design);
      const inForce = record.versions.rules.version;
      const set = inForce === null ? null : await rules(db).version(orgId, inForce);
      const review = found.reviewId ? await store.review(orgId, found.reviewId) : null;
      const text = at && !at.textDeletedAt ? at.text : null;
      // "No AI here" is a way to meet an AI rule, so it only counts when no reviewer found it unsaid.
      const said = (review?.answers ?? []).map(({ checked }) => verdictsIn(checked));
      const unsaid = new Set(said.flatMap((each) => each.unclear));
      const named = new Set([
        ...(text?.match(/\b[A-Z]{2,}-\d+\b/g) ?? []),
        ...record.findings.map(({ rule }) => rule),
        ...said.flatMap((each) => each.met.filter((id) => !unsaid.has(id))),
      ]);
      const must = (set?.rules ?? []).filter(({ strength }) => strength === "must");
      const applies = must.filter(({ id }) => named.has(id));
      return {
        ...{ decision: record.id, version: record.versions.design, text },
        standards: applies.map(({ id, name, owner }) => ({ id, name, owner })),
        silent: must.length - applies.length,
      };
    },

    /** The signed design, for whoever builds from it. */
    async signedDesign(orgId: string, designId: string | null): Promise<DeliveryView["design"]> {
      if (!designId) return null;
      const store = designs(db);
      const [found] = await store.decisions(orgId, { system: designId, statuses: ["signed"] });
      if (!found) return null;
      const { record } = found;
      const at = await store.version(orgId, designId, record.versions.design);
      return {
        ...{ id: designId, name: record.designName, version: record.versions.design },
        decision: record.id,
        sections:
          at && !at.textDeletedAt
            ? designSections(at.text, at.parts, at.source.files)
                .map(({ heading }) => heading)
                // Its title is a heading too, and nothing is done there.
                .filter((heading) => !heading.includes(record.designName))
            : [],
      };
    },
  };
}

import type { Db } from "./db.ts";
import type { EmailDetail, EmailKind } from "./emails.ts";
import { hasFeature } from "./features.ts";
import { followUp } from "./follow-up.ts";
import { benefitsAreDue, peopleWith } from "./delivery.ts";
import { designs } from "./designs.ts";
import { emails } from "./emails.ts";
import { failureOf, type Log } from "./log.ts";
import type { Letter, Mail, Unsent } from "./mail.ts";
import { requests } from "./requests.ts";
import { can, signs, type Worker } from "./roles.ts";
import { findWorker } from "./workers.ts";

// Sends the emails that are waiting (emails.ts), makes their words, and says how each one went. Two
// servers can both do it: each takes different emails.

/** Tries for one email, and the minutes before the next, times the tries so far. */
const TRIES = 5;
const WAIT_MINUTES = 5;
/** How many one round sends at most. */
const ROUND = 100;
/** How long the list of sent emails is kept. */
const KEEP_DAYS = 90;
const SHOWN = 100;

export type EmailStatus = "waiting" | "sent" | "not-sent" | "failed";
export type WhyNot = Unsent | "switched-off" | "no-access";

interface EmailRow {
  id: string | number;
  org_id: string;
  person_id: string;
  design_id: string | null;
  request_id: string | null;
  /** What the design or the request is called. */
  design: string;
  kind: EmailKind;
  detail: EmailDetail;
  by: string | null;
  tries: number;
}

const RESULTS = {
  approve: ["approved", ""],
  "approve-with-conditions": ["approved", " with conditions"],
  reject: ["rejected", ""],
} as const;
const ANSWERS = {
  "go-ahead": "go ahead",
  "use-existing": "use what we have",
  "not-now": "not now",
} as const;
const day = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-AU", {
    ...{ day: "numeric", month: "long", year: "numeric", timeZone: "UTC" },
  });

/** The words of one email. Each says what happened, what to do, and where. */
export function letterFor(
  row: Pick<EmailRow, "kind" | "detail" | "by" | "design" | "design_id" | "request_id">,
  to: Pick<Worker, "name" | "email" | "roles">,
  /** Where the web app is. */
  origin: string,
): Letter {
  // On one line, and short enough for a subject.
  const name = row.design.replaceAll(/\s+/g, " ").trim().slice(0, 120);
  const by = row.by ?? "A reviewer";
  const reviewer = signs(to);
  const [did, how] = RESULTS[row.detail.result ?? "approve"];
  const { subject, says } = {
    "to-decide": {
      subject: `Ready for your decision: ${name}`,
      says: `The AI reviewers have finished with "${name}". It's waiting for a reviewer to decide.`,
    },
    "handed-over": {
      subject: `Handed to you: ${name}`,
      says: `${by} handed "${name}" to you to review.`,
    },
    changes: {
      subject: `Changes requested: ${name}`,
      says: `${by} sent "${name}" back and asked for changes.`,
    },
    decided: {
      subject: `${row.detail.result === "reject" ? "Rejected" : "Approved"}: ${name}`,
      says: `${by} ${did} "${name}"${how}.`,
    },
    message: {
      subject: `New message: ${name}`,
      says: `${by} wrote to you about "${name}".`,
    },
    "condition-due": {
      subject: `Condition due soon: ${name}`,
      says: `A condition of the approval of "${name}" is due by ${day(row.detail.dueOn ?? "")}.`,
    },
    "exception-due": {
      subject: `Exception ending soon: ${name}`,
      says: `An exception on "${name}" runs out on ${day(row.detail.dueOn ?? "")}. Extend it, or ask for the fix.`,
    },
    "request-sent": {
      subject: `For you to back: ${name}`,
      says: `${by} is asking you to back a request: "${name}". It's one page, and nothing is spent by backing it.`,
    },
    "request-message": {
      subject: `New message: ${name}`,
      says: `${by} wrote to you about the request "${name}".`,
    },
    "request-decided": {
      subject: `Answered: ${name}`,
      says: `${by} answered the request "${name}": ${ANSWERS[row.detail.answer ?? "not-now"]}. The reason is on its page.`,
    },
    "request-joined": {
      subject: `Someone else needs this too: ${name}`,
      says: `${by} needs the same thing, and joined your request "${name}".`,
    },
    "request-withdrawn": {
      subject: `Withdrawn: ${name}`,
      says: `${by} took back the request "${name}", so there's nothing for you to do.`,
    },
    "case-ready": {
      subject: `Needs a business case: ${name}`,
      says: `${by} backed the request "${name}". It's in your queue, for you or another analyst to pick up.`,
    },
    "case-sent": {
      subject: `Business case for you to sign: ${name}`,
      says: `${by} finished the business case for "${name}". Sign it, or send it back with what to change.`,
    },
    "case-returned": {
      subject: `Business case sent back: ${name}`,
      says: `${by} sent the business case for "${name}" back to you. What to change is under Messages.`,
    },
    "case-signed": {
      subject: `Business case signed: ${name}`,
      says: `${by} signed the business case for "${name}".`,
    },
    "design-ready": {
      subject: `Ready to design: ${name}`,
      says: `The money for "${name}" is approved. The business case and its requirements are ready for you or another solution architect to pick up.`,
    },
    "project-ready": {
      subject: `Ready to mobilise: ${name}`,
      says: `The money for "${name}" is approved. Its starter pack is ready for you or another project manager to pick up.`,
    },
    "build-ready": {
      subject: `Ready to build: ${name}`,
      says: `The design for "${name}" is signed. Its build pack is ready for you or another delivery lead to pick up.`,
    },
    "build-changed": {
      subject: `This changed: ${name}`,
      says: `${by} says something changed while building "${name}". It can't go live until the architect or a reviewer answers.`,
    },
    "build-answered": {
      subject: `Your change was answered: ${name}`,
      says: `${by} answered the change you raised on "${name}".`,
    },
    "results-ready": {
      subject: `Test results for you to accept: ${name}`,
      says: `Everything "${name}" had to show is confirmed. It can go live once you accept the results.`,
    },
    "went-live": row.detail.off
      ? { subject: `It's off: ${name}`, says: `${by} finished "${name}". It's switched off.` }
      : { subject: `It's live: ${name}`, says: `${by} put "${name}" live.` },
    "benefits-due": {
      subject: `Did it deliver? ${name}`,
      says: `"${name}" has been live for six months. Say whether it delivered what the business case promised.`,
    },
  }[row.kind];
  // The page for whichever side of the design they're on.
  const tab = row.kind === "message" ? "/messages" : "";
  const link = row.request_id
    ? `${origin}/requester#/early-checks/${row.request_id}`
    : reviewer
      ? `${origin}/reviewer#/designs/${row.design_id ?? ""}${tab}`
      : `${origin}/requester#/requests/${row.design_id ?? ""}${tab}`;
  // Whoever took it back closed its page to everyone else.
  const where = row.kind === "request-withdrawn" ? [] : [`Open it: ${link}`];
  return {
    to: { name: to.name, email: to.email },
    subject,
    text: [
      `Hi ${to.name.split(" ")[0] ?? to.name},`,
      says,
      ...where,
      "To stop these emails, open the menu under your name in arch-desk.",
    ].join("\n\n"),
  };
}

const EMAIL = `
  SELECT e.id, e.org_id, e.person_id, e.design_id, e.request_id, e.kind, e.detail, e.tries,
         coalesce(d.name, r.title, r.words) AS design, b.name AS by
    FROM emails e LEFT JOIN designs d ON d.id = e.design_id
    LEFT JOIN requests r ON r.id = e.request_id
    LEFT JOIN people b ON b.id = e.detail ->> 'by'`;

/** Why this person shouldn't get it now, or null. They may have left since it was made. */
async function whyNot(db: Db, row: EmailRow, to: Worker | null): Promise<WhyNot | null> {
  if (to?.orgId !== row.org_id) return "no-access";
  if (!to.emails || !to.features.includes("emails")) return "switched-off";
  if (row.request_id) {
    if (!to.features.includes("requests") || !can(to.roles, "requests.read")) return "no-access";
    // The news that it's withdrawn is all there is left to tell.
    if (row.kind === "request-withdrawn") return null;
    return (await requests(db).open(to, row.request_id)) ? null : "no-access";
  }
  if (signs(to)) return null;
  const { rows } = await db.query<{ team_id: string }>(
    "SELECT team_id FROM designs WHERE id = $1",
    [row.design_id],
  );
  return to.teams.some((team) => team.id === rows[0]?.team_id) ? null : "no-access";
}

/**
 * Sends what's waiting. With no way to send, each is marked with why, so switching a mail server on
 * later never sends old news.
 */
export async function sendWaiting(
  db: Db,
  mail: Mail | Unsent,
  origin: string,
  log: Log,
): Promise<void> {
  for (let sent = 0; sent < ROUND; sent += 1) {
    // Taken by moving its next try, so another server leaves it, and one that stops halfway tries again.
    const { rows: taken } = await db.query<{ id: string }>(
      `UPDATE emails SET tries = tries + 1,
              next_try = now() + make_interval(mins => $1 * (tries + 1))
        WHERE id = (SELECT id FROM emails WHERE status = 'waiting' AND next_try <= now()
                     ORDER BY id LIMIT 1 FOR UPDATE SKIP LOCKED)
        RETURNING id`,
      [WAIT_MINUTES],
    );
    if (!taken[0]) return;
    const { rows } = await db.query<EmailRow>(`${EMAIL} WHERE e.id = $1`, [taken[0].id]);
    const row = rows[0];
    if (!row) continue;
    const end = (status: EmailStatus, why: WhyNot | null = null) =>
      db.query("UPDATE emails SET status = $2, why = $3, ended_at = now() WHERE id = $1", [
        row.id,
        status,
        why,
      ]);
    const to = await findWorker(db, row.person_id);
    const stop = (await whyNot(db, row, to)) ?? (typeof mail === "string" ? mail : null);
    if (stop || !to || typeof mail === "string") {
      await end("not-sent", stop);
      continue;
    }
    try {
      await mail.send(letterFor(row, to, origin));
      await end("sent");
    } catch (error) {
      // A mail server's answer can hold an address, so the log only gets what kind of failure it was.
      const { kind, tries: attempt } = row;
      const design = row.design_id ?? row.request_id;
      log("email-failed", {
        org: row.org_id,
        kind,
        design: design ?? "",
        attempt,
        ...failureOf(error),
      });
      if (attempt >= TRIES) await end("failed");
    }
  }
}

/** Tells whoever answers for it about each condition that's due soon, once. */
export async function remindOfConditions(db: Db): Promise<void> {
  const { rows } = await db.query<{ id: string }>("SELECT id FROM organisations ORDER BY id");
  for (const { id: orgId } of rows) {
    if (!(await hasFeature(db, orgId, "emails"))) continue;
    for (const each of await followUp(db).conditions(orgId)) {
      // With evidence in, it's the reviewer's turn.
      if (each.state !== "soon" || each.evidence.at(-1)?.kind === "evidence") continue;
      await emails(db).conditionDue(orgId, each.design.id, {
        ...{ decision: each.decisionId, n: each.n, dueOn: each.dueOn },
        owner: each.accountable?.id ?? null,
      });
    }
  }
}

/** Tells the security reviewers, or its owner when there are none, before an exception runs out. */
export async function remindOfExceptions(db: Db): Promise<void> {
  const { rows } = await db.query<{ id: string }>("SELECT id FROM organisations ORDER BY id");
  for (const { id: orgId } of rows) {
    if (!(await hasFeature(db, orgId, "emails"))) continue;
    const ending = (await designs(db).exceptions(orgId)).filter(({ state }) => state === "ending");
    if (!ending.length) continue;
    const security = await peopleWith(db, orgId, "security");
    for (const { id, designId, endsOn, riskOwner } of ending) {
      const to = security.length ? security : riskOwner ? [riskOwner.id] : [];
      await emails(db).exceptionDue(orgId, designId, { id, endsOn }, to);
    }
  }
}

/** Asks each sponsor, once, whether what they paid for delivered. */
export async function remindOfBenefits(db: Db): Promise<void> {
  const { rows } = await db.query<{ id: string; org_id: string; sponsor_id: string }>(
    `SELECT DISTINCT r.id, r.org_id, r.sponsor_id FROM requests r
       JOIN request_approvals a ON a.request_id = r.id AND a.step = 'live' AND a.agreed
      WHERE r.sponsor_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM request_approvals b WHERE b.request_id = r.id AND b.step = 'benefits')`,
  );
  for (const { id, org_id: orgId, sponsor_id: sponsorId } of rows) {
    const sponsor = await findWorker(db, sponsorId);
    const row = sponsor && (await requests(db).row(sponsor, id));
    if (row && benefitsAreDue(row)) await emails(db).benefitsDue(orgId, id, sponsorId);
  }
}

/** What was sent a while ago goes. It keeps what's told only once, or it would be told again. */
export async function forgetOldEmails(db: Db): Promise<void> {
  await db.query(
    `DELETE FROM emails WHERE status <> 'waiting' AND once IS NULL
        AND made_at < now() - make_interval(days => $1)`,
    [KEEP_DAYS],
  );
}

export interface SentEmail {
  id: string;
  to: { name: string; email: string };
  kind: EmailKind;
  /** The design's id, or the request's. */
  design: string;
  at: string;
  status: EmailStatus;
  why: WhyNot | null;
  /** Only in a demo. An admin sees no designs, and a subject names one. */
  letter: { subject: string; text: string } | null;
}

/** The newest emails, for an admin. */
export async function sentEmails(
  db: Db,
  orgId: string,
  { demo, origin }: { demo: boolean; origin: string },
): Promise<SentEmail[]> {
  const { rows } = await db.query<
    EmailRow & {
      name: string;
      email: string;
      roles: Worker["roles"];
      made_at: Date;
      ended_at: Date | null;
      status: EmailStatus;
      why: WhyNot | null;
    }
  >(
    `SELECT e.*, coalesce(d.name, q.title, q.words) AS design, b.name AS by, p.name, p.email,
            (SELECT coalesce(jsonb_agg(r.role), '[]') FROM person_roles r
              WHERE r.person_id = p.id AND r.org_id = e.org_id) AS roles
       FROM emails e LEFT JOIN designs d ON d.id = e.design_id
       LEFT JOIN requests q ON q.id = e.request_id JOIN people p ON p.id = e.person_id
       LEFT JOIN people b ON b.id = e.detail ->> 'by'
      WHERE e.org_id = $1 ORDER BY e.id DESC LIMIT $2`,
    [orgId, SHOWN],
  );
  return rows.map((row) => {
    const { subject, text } = letterFor(row, row, origin);
    return {
      id: String(row.id),
      to: { name: row.name, email: row.email },
      kind: row.kind,
      design: row.design_id ?? row.request_id ?? "",
      at: new Date(row.ended_at ?? row.made_at).toISOString(),
      status: row.status,
      why: row.why,
      letter: demo ? { subject, text } : null,
    };
  });
}

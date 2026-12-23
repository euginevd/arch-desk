import type { Db } from "./db.ts";
import { TEAMS } from "./catalogue.ts";
import { ROLE_WORDS, type Role } from "./roles.ts";

// The audit log in words. Every action the code logs has a line here, and a test fails when one
// is missing. Entries are never changed, so an old action keeps its line after the code stops
// logging it.

type Detail = Record<string, unknown>;
interface Names {
  /** A person's name, from their id. */
  person: (id: unknown) => string;
  /** A project team's name, from its id. */
  team: (id: unknown) => string;
}

const text = (value: unknown) =>
  typeof value === "string" || typeof value === "number" ? String(value) : "";
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const several = (words: string[]) =>
  words.length < 2
    ? (words[0] ?? "")
    : `${words.slice(0, -1).join(", ")} and ${words.at(-1) ?? ""}`;
const roles = (value: unknown) => {
  const names = list(value).map((role) =>
    (typeof role === "string" && Object.hasOwn(ROLE_WORDS, role)
      ? ROLE_WORDS[role as Role].name
      : text(role)
    ).toLowerCase(),
  );
  return `${several(names)} role${names.length === 1 ? "" : "s"}`;
};
/** A long id is cut to its start, which is enough to find it. */
const short = (value: unknown) => text(value).slice(0, 8);
const count = (n: unknown, one: string) => `${text(n) || "0"} ${one}${n === 1 ? "" : "s"}`;
const day = (value: unknown) => {
  const date = new Date(text(value));
  return Number.isNaN(date.getTime())
    ? text(value)
    : date.toLocaleDateString("en-AU", {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      });
};
const RESULTS: Record<string, string> = {
  approve: "approve",
  "approve-with-conditions": "approve with conditions",
  go: "go",
  "go-with-conditions": "go with conditions",
  "no-go": "no-go",
};
/** Why a work login was refused. */
const REFUSED: Record<string, string> = {
  "no-role": "it has no role here",
  "email-taken": "someone here already has its email",
  "already-linked": "it belongs to someone else here",
  "link-used": "the one-time link was used up",
  "last-administrator": "it would leave no administrator with a passkey",
  "someone-else": "a different person came back",
  "not-recent": "nothing showed they had just signed in",
  "provider-down": "the sign-in service didn't answer",
  setup: "single sign-on isn't set up right",
};
const ALERTS: Record<string, string> = {
  queue: "reviews waiting too long",
  review: "a review that didn't finish",
  findings: "an agent that's wrong more than usual",
  "sign-ins": "a jump in failed sign-ins",
  budget: "the monthly AI budget",
};
const result = (d: Detail) => RESULTS[text(d.result)] ?? text(d.result);

export const AUDIT_WORDS: Record<string, (d: Detail, names: Names) => string> = {
  // Signing in
  // Entries from before there was single sign-on name no method.
  "auth.sign_in": (d) =>
    d.method === "work-login" ? "Signed in with their work login" : "Signed in with a passkey",
  "auth.sign_in.refused": (d) =>
    d.method === "work-login"
      ? `Was refused a sign-in with a work login, because ${REFUSED[text(d.why)] ?? "it didn't check out"}`
      : "Was refused a sign-in, because the passkey didn't check out",
  "auth.enrol.link": (d, n) => `Made a one-time sign-in link for ${n.person(d.person)}`,
  "auth.passkey.add": (d) => `Added a passkey${d.label ? `, ${text(d.label)}` : ""}`,
  "auth.passkey.remove": () => "Removed a passkey",

  // Settings
  "workspace.name": (d) => `Changed the company name to ${text(d.to)}`,
  "workspace.logo": () => "Changed the company logo",
  "workspace.logo.remove": () => "Removed the company logo",
  "workspace.retention": (d) =>
    typeof d.to === "number"
      ? `Set designs to be deleted after ${count(d.to, "day")}`
      : "Set designs to be kept for good",
  "module.switch": (d) => {
    const name = TEAMS.find((team) => team.feature === d.feature)?.name ?? text(d.feature);
    return `Turned ${name} ${d.on ? "on" : "off"}`;
  },
  "person.add": (d, n) =>
    `Added ${n.person(d.person)}${d.from === "work-login" ? ", who signed in with their work login" : ""}${list(d.roles).length ? ` with the ${roles(d.roles)}` : ""}`,
  "person.link": (d, n) =>
    `Moved ${n.person(d.person)} to their work login${d.passkeys ? ". Their old passkeys stopped working" : ""}`,
  "person.roles": (d, n) => {
    const given = list(d.given).length ? `gave ${n.person(d.person)} the ${roles(d.given)}` : "";
    const taken = list(d.taken).length
      ? `took away ${given ? "their" : `${n.person(d.person)}'s`} ${roles(d.taken)}`
      : "";
    const words = several([given, taken].filter(Boolean));
    const from = d.from === "work-login" ? ", because their work login says so" : "";
    return words.charAt(0).toUpperCase() + words.slice(1) + from;
  },
  "person.teams": (d, n) => {
    const joined = several(list(d.joined).map(n.team));
    const left = several(list(d.left).map(n.team));
    if (!left) return `Added ${n.person(d.person)} to ${joined}`;
    if (!joined) return `Took ${n.person(d.person)} off ${left}`;
    return `Moved ${n.person(d.person)} from ${left} to ${joined}`;
  },
  "person.remove": (d, n) => `Removed ${n.person(d.person)}`,
  "person.reset": (d, n) =>
    `Reset ${n.person(d.person)}'s sign-in. Their old passkeys stopped working`,
  "team.add": (d) => `Added the project team ${text(d.name)}`,
  "models.choose": (d) =>
    d.all ? `Chose ${text(d.all)} as the AI model` : "Changed which AI model the agents use",
  "models.budget": (d) =>
    typeof d.monthlyUsd === "number"
      ? `Set the monthly AI budget to US$${text(d.monthlyUsd)}`
      : "Took away the monthly AI budget",
  "models.provider.confirm": (d) =>
    `Confirmed what the AI model's provider keeps, as checked on ${day(d.checkedOn)}`,
  "models.test": (d) => `Started an accuracy test of ${text(d.model)}`,
  "models.test-stop": (d) => `Stopped accuracy test ${short(d.test)}`,

  // Alerts
  "alert.handle": (d) => `Marked an alert as handled: ${ALERTS[text(d.kind)] ?? text(d.kind)}`,

  // Rules
  "rules.connect": (d) => `Connected the rules to ${text(d.repo)}, branch ${text(d.branch)}`,
  "rules.load": (d) =>
    `Loaded rules version ${text(d.version)}, with ${count(d.rules, "rule")}${
      d.problems ? ` and ${count(d.problems, "problem")}` : ""
    }`,
  "rules.publish": (d) => `Published rules version ${text(d.version)}`,

  // The demo
  "demo.load": () => "Loaded the demo's made-up designs",

  // Designs and decisions
  "design.submit": (d) => `Sent in design ${text(d.design)}, version ${text(d.version)}`,
  "design.text-deleted": (d) =>
    `Deleted the text of design ${text(d.design)}, version ${text(d.version)}, after ${count(d.days, "day")}`,
  "review.load": (d) =>
    `Loaded a review from a coding agent as design ${text(d.design)}, version ${text(d.version)}${
      d.rules === d.rulesInUse
        ? ""
        : `. It used rules version ${text(d.rules)}, not the published version ${text(d.rulesInUse)}`
    }`,
  "review.carry-on": (d) => `Told the review of design ${text(d.design)} to carry on`,
  "finding.accept": (d) =>
    `Accepted finding ${text(d.finding)} on ${text(d.decision)} until ${day(d.endsOn)}`,
  "finding.claim-fixed": (d) =>
    `Said finding ${text(d.finding)} on design ${text(d.design)} is fixed`,
  "finding.unclaim-fixed": (d) =>
    `Took back that finding ${text(d.finding)} on design ${text(d.design)} is fixed`,
  "finding.ask": (d) =>
    `Asked an agent about finding ${text(d.finding)} on design ${text(d.design)}`,
  "finding.mark": (d) =>
    `Marked finding ${text(d.finding)} on design ${text(d.design)} as ${d.right ? "right" : "wrong"}`,
  "miss.record": (d) => `Recorded a problem the agents missed on design ${text(d.design)}`,
  "exception.ask-fix": (d) =>
    `Asked for the fix behind exception ${text(d.exception)} on design ${text(d.design)}`,
  "decision.edit": (d) => `Edited the draft ${text(d.decision)} for design ${text(d.design)}`,
  "decision.pack": (d) => `Made the evidence pack for ${text(d.decision)}`,
  "exception.extend": (d) => `Extended exception ${text(d.extends)} until ${day(d.endsOn)}`,
  "decision.send-back": (d) => `Sent design ${text(d.design)} back`,
  "decision.sign": (d) => `Signed ${text(d.decision)} for design ${text(d.design)}: ${result(d)}`,

  // Ask the desk. The question itself is only the person's to read.
  "threat-model.ask": (d) =>
    `Asked for a threat model of ${text(d.design)}, version ${text(d.version)}`,
  "threat-model.write": (d) =>
    `The security architect wrote ${text(d.threatModel)}, a threat model of ${text(d.design)}, version ${text(d.version)}, with ${count(d.threats, "threat")}`,
  "threat-model.lock": (d) => `Locked ${text(d.threatModel)} with decision ${text(d.decision)}`,
  "desk.ask": () => "Asked the desk a question",

  // Go-live testing
  "system.add": (d) => `Added the AI system ${text(d.name)}`,
  "system.repo.connect": (d) => `Connected ${text(d.repo)} to ${text(d.system)}`,
  "system.repo.remove": (d) => `Disconnected ${text(d.repo)} from ${text(d.system)}`,
  "system.endpoint.set": (d) => `Set the test endpoint for ${text(d.system)}`,
  "system.endpoint.approve": (d) => `Approved the test endpoint for ${text(d.system)}`,
  "system.endpoint.remove": (d) => `Removed the test endpoint from ${text(d.system)}`,
  "review.start": (d) => `Started a go-live review of ${text(d.system)}`,
  "review.stop": (d) => `Stopped go-live review ${short(d.review)}`,
  "review.map.correct": (d) => `Corrected the system map in go-live review ${short(d.review)}`,
  "review.threat.decide": (d) =>
    d.status === "proposed"
      ? `Put threat ${text(d.threat)} back in go-live review ${short(d.review)}`
      : `${d.status === "dropped" ? "Dropped" : "Accepted"} threat ${text(d.threat)} in go-live review ${short(d.review)}`,
  "review.plan.accept": (d) => `Accepted the test plan for go-live review ${short(d.review)}`,
  "review.finding.triage": (d) => {
    const did = {
      confirmed: "Confirmed",
      false_positive: "Marked as a false positive:",
      accepted_risk: "Accepted the risk of",
    }[text(d.status)];
    return `${did ?? "Reopened"} finding ${text(d.finding)} in go-live review ${short(d.review)}`;
  },
  "review.fix.start": (d) => `Asked for fixes in go-live review ${short(d.review)}`,
  "review.retest.start": (d) => `Started a retest in go-live review ${short(d.review)}`,
  "review.controls.start": (d) => `Mapped the controls in go-live review ${short(d.review)}`,
  "review.proposal.decide": (d) =>
    `${d.status === "approved" ? "Approved" : "Rejected"} proposal ${text(d.proposal)} in go-live review ${short(d.review)}`,
  "review.sign": (d) => `Signed the go-live decision for review ${short(d.review)}: ${result(d)}`,
};

/** One entry in words. An action with no line still shows, as its own name. */
export const inWords = (action: string, detail: Detail, names: Names): string =>
  (AUDIT_WORDS[action] ?? (() => action.replaceAll(/[._-]/g, " ")))(detail, names);

export interface AuditEntry {
  id: number;
  at: string;
  /** Who did it, or null when it was the server or an agent. */
  by: string | null;
  action: string;
  what: string;
}

export const AUDIT_PAGE = 50;

/**
 * A page of the log, newest first. `next` is what to ask for after it. Sign-ins from before the
 * log named an organisation are shown when the person is in this one.
 */
export async function auditPage(
  db: Db,
  orgId: string,
  before: number | null,
  /** Actions to leave out. */
  without: readonly string[] = [],
): Promise<{ entries: AuditEntry[]; next: number | null }> {
  const { rows } = await db.query<{
    id: string | number;
    at: Date;
    by: string | null;
    action: string;
    detail: Detail;
  }>(
    `SELECT l.id, l.at, p.name AS by, l.action, l.detail
       FROM audit_log l LEFT JOIN people p ON p.id = l.actor_id
      WHERE ($2::bigint IS NULL OR l.id < $2::bigint) AND l.action <> ALL($4::text[])
        AND (l.org_id = $1 OR (l.org_id IS NULL AND EXISTS (
              SELECT 1 FROM person_roles r WHERE r.person_id = l.actor_id AND r.org_id = $1)))
      ORDER BY l.id DESC LIMIT $3`,
    [orgId, before, AUDIT_PAGE + 1, without],
  );
  const page = rows.slice(0, AUDIT_PAGE);
  const names = await namesFor(
    db,
    orgId,
    page.map((row) => row.detail),
  );
  return {
    entries: page.map((row) => ({
      id: Number(row.id),
      at: new Date(row.at).toISOString(),
      by: row.by,
      action: row.action,
      what: inWords(row.action, row.detail, names),
    })),
    next: rows.length > AUDIT_PAGE ? Number(page.at(-1)?.id) : null,
  };
}

async function namesFor(db: Db, orgId: string, details: Detail[]): Promise<Names> {
  const ids = details.map((detail) => text(detail.person)).filter(Boolean);
  const people = await db.query<{ id: string; name: string }>(
    "SELECT id, name FROM people WHERE id = ANY($1::text[])",
    [ids],
  );
  const teams = await db.query<{ id: string; name: string }>(
    "SELECT id, name FROM project_teams WHERE org_id = $1",
    [orgId],
  );
  const named = (rows: { id: string; name: string }[]) => (id: unknown) =>
    rows.find((row) => row.id === id)?.name ?? (text(id) || "someone");
  return { person: named(people.rows), team: named(teams.rows) };
}

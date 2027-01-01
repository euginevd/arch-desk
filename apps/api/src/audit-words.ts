import type { Db } from "./db.ts";
import { FEATURE_LIST, PHASES } from "./features.ts";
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
/** Roles that are gone. The log still names them. */
const GONE: Readonly<Record<string, string>> = {
  reviewer: "Reviewing architect",
  chief_architect: "Architect",
  operator: "Operator",
  rules_owner: "Rules owner",
  risk_audit: "Risk and audit",
};
/** What each step someone writes down is about. */
const STEP_SAID: Record<string, string> = {
  board: "Recorded the review board's answer",
  money: "Recorded whether the money is approved",
  team: "Recorded the team",
  plan: "Recorded whether the plan is signed",
  release: "Recorded whether the money is released",
  results: "Answered on the test results",
  live: "Put it live",
  benefits: "Answered whether it delivered",
};
const REQUEST_RESULT: Readonly<Record<string, string>> = {
  "go-ahead": "go ahead",
  "use-existing": "use what we have",
  "not-now": "not now",
};
/** Features that lost their switch. They're always on now, and the log still names them. */
const ALWAYS_ON: Readonly<Record<string, string>> = {
  comments: "Comments on a design",
  templates: "Design templates",
  "design-search": "Search inside designs",
  "auditor-pack": "Auditor's pack",
  "model-evaluations": "Model evaluations",
  "model-choice": "Model choice",
};
const switched = (id: unknown) => {
  const phase = PHASES.find((each) => each.id === id);
  return phase
    ? `the ${phase.name} phase`
    : (FEATURE_LIST.find((each) => each.id === id)?.name ?? ALWAYS_ON[text(id)] ?? text(id));
};
const roles = (value: unknown) => {
  const names = list(value).map((role) =>
    (typeof role === "string" && Object.hasOwn(ROLE_WORDS, role)
      ? ROLE_WORDS[role as Role].name
      : (GONE[text(role)] ?? text(role))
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
/** What was found in a draft, never the words themselves. */
const FOUND: Record<string, string> = {
  "private-key": "a private key",
  key: "an access key",
  password: "a password",
  card: "a card number",
  "tax-file-number": "a tax file number",
  medicare: "a Medicare number",
  "bank-account": "a bank account number",
  "birth-date": "someone's date of birth",
  health: "something private about someone",
  passport: "a passport number",
  licence: "a driver licence number",
  address: "someone's home address",
  contacts: "a list of people's contact details",
  instruction: "words meant for the AI",
};
const foundWords = (value: unknown) =>
  several(list(value).map((kind) => FOUND[text(kind)] ?? "something"));
const ROUTE_WORDS: Record<string, string> = {
  anthropic: "Claude direct",
  "bedrock-au": "Claude on Amazon Bedrock in Australia",
  local: "a local model",
};
/** Why a work login was refused. */
const REFUSED: Record<string, string> = {
  "no-role": "it has no role here",
  "email-taken": "someone here already has its email",
  "already-linked": "it belongs to someone else here",
  "link-used": "the one-time link was used up",
  "last-administrator": "it would leave no admin with a passkey",
  "someone-else": "a different person came back",
  "not-recent": "nothing showed they had just signed in",
  "no-mfa": "nothing showed they used multi-factor authentication",
  "not-strong": "nothing showed the stronger sign-in that signing needs",
  "provider-down": "the sign-in service didn't answer",
  setup: "single sign-on isn't set up right",
};
const ALERTS: Record<string, string> = {
  queue: "reviews waiting too long",
  review: "a review that didn't finish",
  findings: "an agent that's wrong more than usual",
  "sign-ins": "a jump in failed sign-ins",
  "backup-admin": "a sign-in by the backup admin",
  budget: "the monthly AI budget",
};
const result = (d: Detail) => RESULTS[text(d.result)] ?? text(d.result);

export const AUDIT_WORDS: Record<string, (d: Detail, names: Names) => string> = {
  // Signing in
  // Entries from before there was single sign-on name no method.
  "auth.sign_in": (d) =>
    d.method === "work-login"
      ? "Signed in with their work login"
      : d.backup
        ? "Signed in with a passkey, as the backup admin"
        : "Signed in with a passkey",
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
  "module.switch": (d) => `Turned ${switched(d.feature)} ${d.on ? "on" : "off"}`,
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
  "person.specialties": (d, n) =>
    list(d.now).length
      ? `Made ${n.person(d.person)} a ${several(list(d.now).map(text))} reviewer`
      : `Took the security tag off ${n.person(d.person)}`,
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
  "team.reviewer": (d, n) =>
    d.to
      ? `Made ${n.person(d.to)} the reviewer for ${n.team(d.team)}`
      : `Left ${n.team(d.team)} with no reviewer`,
  "models.choose": (d) =>
    d.all ? `Chose ${text(d.all)} as the AI model` : "Changed which AI model the agents use",
  "models.budget": (d) =>
    typeof d.monthlyUsd === "number"
      ? `Set the monthly AI budget to US$${text(d.monthlyUsd)}`
      : "Took away the monthly AI budget",
  "models.provider.confirm": (d) =>
    `Confirmed what the AI model's provider keeps, as checked on ${day(d.checkedOn)}`,
  "models.marking": (d) =>
    `Let documents marked up to ${text(d.to)} go to ${ROUTE_WORDS[text(d.route)] ?? text(d.route)}. It was ${text(d.from)}`,
  "models.test": (d) => `Started an accuracy check of ${text(d.model)}`,
  "models.test-stop": (d) => `Stopped accuracy check ${short(d.test)}`,

  // Alerts
  "alert.handle": (d) => `Marked an alert as handled: ${ALERTS[text(d.kind)] ?? text(d.kind)}`,

  // Rules
  "rules.connect": (d) =>
    d.access === "upload"
      ? "Switched the rules to uploaded files"
      : `Connected the rules to ${text(d.repo)}, branch ${text(d.branch)}`,
  "rules.disconnect": (d) => `Removed the rules connection to ${text(d.repo)}`,
  "rules.github-app": (d) => `Made the GitHub App ${text(d.app)}, for ${text(d.owner)}`,
  "rules.load": (d) =>
    `Loaded rules version ${text(d.version)}, with ${count(d.rules, "rule")}${
      d.problems ? ` and ${count(d.problems, "problem")}` : ""
    }${d.systems ? `, and a list of ${count(d.systems, "system")}` : ""}`,
  "rules.publish": (d) => `Published rules version ${text(d.version)}`,

  // The demo
  "demo.reset": () => "Reset the demo to its first day",
  "demo.load": () => "Added the first designs",
  "demo.load-bank": () => "Added the bank's designs",
  "demo.load-aml": () => "Added the AML design, with its second version",
  "demo.load-threats": () => "Added the first threat model",
  "demo.load-plan": () => "Added the list of systems and its plans",
  "demo.five-roles": () => "Gave each of the five roles its own person",
  "demo.four-roles": () => "Moved the demo's people to the four roles",
  "demo.architecture-only": () => "Started with only Architecture switched on",
  "demo.load-go-live": () => "Added the go-live reviews",

  // Designs and decisions
  "design.confirm": (d) =>
    `Said design ${text(d.design)}, version ${text(d.version)}, is correct before it was reviewed`,
  "design.submit": (d) => `Submitted design ${text(d.design)}, version ${text(d.version)}`,
  "demo.tests": (d) => `Set test runs to use ${d.onPlan ? "a Claude subscription" : "the API key"}`,
  "templates.copy-prompt": (d) => `Turned copying the template prompt ${d.on ? "on" : "off"}`,
  "decision.take-back": (d) =>
    `Took back design ${text(d.design)} to answer its findings, so ${text(d.decision)} was never signed`,
  "draft.removed": (d) => `Took ${foundWords(d.kinds)} out of a draft before the AI read it`,
  "draft.share": (d, n) => `Shared a draft with ${n.person(d.person)}`,
  "draft.unshare": (d, n) => `Stopped sharing a draft with ${n.person(d.person)}`,
  "draft.false-alarm": (d) =>
    `Said what looked like ${foundWords(d.kinds)} in a draft is a false alarm`,
  "design.text-deleted": (d) =>
    `Deleted the text of design ${text(d.design)}, version ${text(d.version)}, after ${count(d.days, "day")}`,
  "design.hand-over": (d, n) =>
    d.from
      ? `Handed design ${text(d.design)} from ${n.person(d.from)} to ${n.person(d.to)}`
      : `Gave design ${text(d.design)} to ${n.person(d.to)}`,
  "design.message": (d) =>
    `Wrote a message on design ${text(d.design)}${d.finding ? ` about finding ${text(d.finding)}` : ""}`,
  "design.comment": (d) => `Commented on design ${text(d.design)}, version ${text(d.version)}`,
  "design.comment-reply": (d) => `Replied to a comment on design ${text(d.design)}`,
  "design.comment-resolved": (d) => `Resolved a comment on design ${text(d.design)}`,
  "design.comment-reopened": (d) => `Opened a comment on design ${text(d.design)} again`,
  "design.comments-deleted": (d) =>
    `Deleted ${count(d.comments, "comment")} on design ${text(d.design)}, after ${count(d.days, "day")}`,
  "design.messages-deleted": (d) =>
    `Deleted ${count(d.messages, "message")} on design ${text(d.design)}, after ${count(d.days, "day")}`,
  "review.load": (d) =>
    `Loaded a review from a coding agent as design ${text(d.design)}, version ${text(d.version)}${
      d.rules === d.rulesInUse
        ? ""
        : `. It used rules version ${text(d.rules)}, not the published version ${text(d.rulesInUse)}`
    }`,
  "review.carry-on": (d) => `Told the review of design ${text(d.design)} to carry on`,
  "finding.accept": (d) =>
    `Accepted finding ${text(d.finding)} on ${text(d.decision)} until ${day(d.endsOn)}`,
  "finding.add": (d) => `Added finding ${text(d.finding)} to design ${text(d.design)}`,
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
  "condition.owner": (d) =>
    `Named ${text(d.owner)} as accountable for condition ${text(d.condition)} of ${text(d.decision)}`,
  "condition.evidence": (d) =>
    `Gave evidence for condition ${text(d.condition)} of ${text(d.decision)} on design ${text(d.design)}`,
  "condition.ask-more": (d) =>
    `Asked for more evidence on condition ${text(d.condition)} of ${text(d.decision)}`,
  "exception.owner": (d) =>
    `Named ${text(d.owner)} as the risk owner of exception ${text(d.exception)}`,
  "exception.close": (d) =>
    `Closed exception ${text(d.exception)} on design ${text(d.design)}, because its gap is fixed`,
  "condition.done": (d) =>
    `Confirmed condition ${text(d.condition)} of ${text(d.decision)} on design ${text(d.design)}`,
  "decision.recommend": (d) =>
    `Recommended an answer on ${text(d.decision)} for design ${text(d.design)}: ${result(d)}`,
  "decision.edit": (d) => `Edited the draft ${text(d.decision)} for design ${text(d.design)}`,
  "decision.pack": (d) => `Made the evidence pack for ${text(d.decision)}`,
  "decision.export": (d) => `Exported ${count(d.count, "signed decision")}`,
  "decision.auditor-pack": (d) =>
    `Exported the auditor pack for ${day(d.from)} to ${day(d.to)}, with ${count(d.count, "signed decision")}`,
  "exception.extend": (d) => `Extended exception ${text(d.extends)} until ${day(d.endsOn)}`,
  "decision.send-back": (d) => `Sent design ${text(d.design)} back`,
  "decision.reject": (d) =>
    `Rejected design ${text(d.design)}, and signed ${text(d.decision)} to say so`,
  "decision.sign": (d) => `Signed ${text(d.decision)} for design ${text(d.design)}: ${result(d)}`,

  // Portfolio plans
  "plan.ask": (d) => `Asked for ${text(d.plan)}, a plan for ${count(d.systems, "system")}`,
  "plan.carry-on": (d) => `Told ${text(d.plan)} to carry on`,
  "request.check": (d) => `Checked request ${text(d.request)}`,
  "request.send": (d) => `Sent request ${text(d.request)} to its sponsor`,
  "request.reuse": (d) => `Closed request ${text(d.request)}, to use what's already there`,
  "request.decide": (d) =>
    `Decided request ${text(d.request)}: ${REQUEST_RESULT[text(d.result)] ?? text(d.result)}`,
  "request.join": (d) => `Joined request ${text(d.joined)}, and closed ${text(d.request)}`,
  "request.withdraw": (d) => `Took back request ${text(d.request)}`,
  "request.approval": (d) =>
    `${STEP_SAID[text(d.step)] ?? text(d.step)}: ${d.agreed ? "yes" : "no"}, for request ${text(d.request)}`,
  "request.project": (d) => `Picked up request ${text(d.request)} to run`,
  "request.build": (d) => `Picked up request ${text(d.request)} to build`,
  "delivery.change": (d) => `Said something changed while building ${text(d.request)}`,
  "delivery.answer": (d) =>
    `Answered a change on ${text(d.request)}: the signed design ${d.covered ? "still covers it" : "doesn't cover it"}`,
  "requirement.link": (d) =>
    `Added the ${d.what === "section" ? "part of the design" : "test"} for must-have ${text(d.requirement)} of ${text(d.request)}`,
  "request.design": (d) => `Picked up request ${text(d.request)} to design`,
  "request.draft": (d) => `Started the design for request ${text(d.request)}`,
  "requirements.finish": (d) => `Finished the business requirements for ${text(d.request)}`,
  "case.take": (d) => `Started writing the business case for ${text(d.request)}`,
  "case.release": (d) => `Put the business case for ${text(d.request)} back in the queue`,
  "case.send": (d) => `Sent the business case for ${text(d.request)} to its sponsor`,
  "case.return": (d) => `Sent the business case for ${text(d.request)} back`,
  "case.sign": (d) => `Signed the business case for ${text(d.request)}`,
  "plan.send-back": (d) => `Sent portfolio plan ${text(d.plan)} back`,
  "plan.sign": (d) =>
    `Signed portfolio plan ${text(d.plan)}${d.replaces ? `, which replaced ${text(d.replaces)}` : ""}`,

  // Ask the desk. The question itself is only the person's to read.
  "decision.checkup": (d) =>
    `Checked ${text(d.decision)} again: it ${d.holds ? "still holds" : "needs changing"}. Next on ${text(d.nextOn)}`,
  "workspace.ai-inventory": (d) =>
    d.url ? `Linked the AI inventory at ${text(d.url)}` : "Took away the link to the AI inventory",
  "threat-model.edit": (d) =>
    `Changed threat model ${text(d.before)} of ${text(d.design)}, which made ${text(d.threatModel)}`,
  "threat-model.sign": (d) => `Signed threat model ${text(d.threatModel)} of ${text(d.design)}`,
  "threat-model.ask": (d) =>
    `Asked for a threat model of ${text(d.design)}, version ${text(d.version)}`,
  "threat-model.write": (d) =>
    `The security reviewer wrote ${text(d.threatModel)}, a threat model of ${text(d.design)}, version ${text(d.version)}, with ${count(d.threats, "threat")}`,
  "factory.start": (d) => `Started build ${text(d.build)} of ${text(d.design)} in Software Factory`,
  "factory.plan": (d) =>
    `The planner split build ${text(d.build)} into ${count(d.issues, "issue")}`,
  "factory.try": (d) =>
    `The agents tried issue ${text(d.issue)} of build ${text(d.build)}, and ${d.passed === true ? "every gate passed" : "a gate stopped it"}`,
  "factory.read": (d) =>
    `Read and passed issue ${text(d.issue)} of build ${text(d.build)}, at commit ${text(d.commit)}`,
  "factory.merge": (d) => `Issue ${text(d.issue)} of build ${text(d.build)} was merged`,
  "factory.check": (d) =>
    `Checked the whole app of build ${text(d.build)}, and ${d.passed === true ? "every gate passed" : "a gate stopped it"}`,
  "factory.approve": (d) =>
    `Approved the release of build ${text(d.build)}, of ${text(d.design)}, at commit ${text(d.commit)}`,
  "factory.send-back": (d) => `Sent build ${text(d.build)} back to the agents`,
  "factory.release": (d) =>
    `Build ${text(d.build)} of ${text(d.design)} was released, with its evidence pack, for decision ${text(d.decision)}`,
  "factory.stop": (d) => `Stopped build ${text(d.build)} of ${text(d.design)}`,
  "factory.again": (d) => `Let the agents try build ${text(d.build)} again`,
  "factory.stop-all": () => "Stopped every Software Factory build, and held every release",
  "factory.lift": () => "Let Software Factory builds go on",
  "threat-model.lock": (d) => `Locked ${text(d.threatModel)} with decision ${text(d.decision)}`,
  "desk.ask": () => "Asked the desk a question",

  // Go-live testing
  // Before systems came from a design, someone typed the name.
  "system.add": (d) =>
    d.design
      ? `Added the system built from design ${text(d.design)}`
      : `Added the AI system ${text(d.name)}`,
  "system.repo.connect": (d) => `Connected ${text(d.repo)} to ${text(d.system)}`,
  "system.repo.remove": (d) => `Disconnected ${text(d.repo)} from ${text(d.system)}`,
  "system.endpoint.set": (d) => `Set the test address for ${text(d.system)}`,
  "system.endpoint.approve": (d) => `Approved the test address for ${text(d.system)}`,
  "system.endpoint.remove": (d) => `Removed the test address from ${text(d.system)}`,
  "review.start": (d) => `Started a go-live review of ${text(d.system)}`,
  "review.stop": (d) => `Stopped go-live review ${short(d.review)}`,
  "review.map.correct": (d) => `Corrected the system map in go-live review ${short(d.review)}`,
  "review.threat.decide": (d) =>
    d.status === "proposed"
      ? `Put threat ${text(d.threat)} back in go-live review ${short(d.review)}`
      : `${d.status === "dropped" ? "Dropped" : "Accepted"} threat ${text(d.threat)} in go-live review ${short(d.review)}`,
  "review.plan.accept": (d) => `Accepted the plan for go-live review ${short(d.review)}`,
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
  "review.fix.made": (d) =>
    `Said the fix for finding ${text(d.finding)} is made in go-live review ${short(d.review)}`,
  "review.draft.start": (d) => `Asked for the decision in go-live review ${short(d.review)}`,
  "review.sign": (d) =>
    d.decision
      ? `Signed the go-live decision ${text(d.decision)} for design ${text(d.design)}: ${result(d)}`
      : `Signed the go-live decision for review ${short(d.review)}: ${result(d)}`,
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

export const AUDIT_PAGE = 18;

/** The log in four parts, so it can be filtered. Each action is in one, by how it starts. */
export const AUDIT_KINDS = {
  work: [
    "threat-model.",
    "design.",
    "review.",
    "finding.",
    "miss.",
    "exception.",
    "decision.",
    "condition.",
    "plan.",
    "desk.",
    "system.",
    "draft.",
    "request.",
    "case.",
    "requirements.",
    "requirement.",
    "delivery.",
    "factory.",
  ],
  rules: ["rules."],
  settings: [
    "workspace.",
    "module.",
    "person.",
    "team.",
    "models.",
    "alert.",
    "demo.",
    "templates.",
  ],
  "sign-ins": ["auth."],
} as const;
export type AuditKind = keyof typeof AUDIT_KINDS;
export const auditKinds = Object.keys(AUDIT_KINDS) as AuditKind[];

export interface AuditFilter {
  kind?: AuditKind | undefined;
  /** A person's id. */
  by?: string | undefined;
  /** Words in what happened, or in who did it. */
  words?: string | undefined;
}
/** The most rows one search reads. The page asks for older ones after that. */
const SEARCHED = 5000;
const BATCH = 500;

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
  filter: AuditFilter = {},
): Promise<{ entries: AuditEntry[]; next: number | null }> {
  const words = filter.words?.trim().toLowerCase();
  if (!words) return onePage(db, orgId, before, AUDIT_PAGE, without, filter);
  // The words are made here, from each entry's ids, so the database can't look for them.
  const entries: AuditEntry[] = [];
  let next = before;
  for (let read = 0; read < SEARCHED; read += BATCH) {
    const page = await onePage(db, orgId, next, BATCH, without, filter);
    for (const entry of page.entries) {
      if (!`${entry.what}\n${entry.by ?? "arch-desk"}`.toLowerCase().includes(words)) continue;
      entries.push(entry);
      if (entries.length === AUDIT_PAGE) return { entries, next: entry.id };
    }
    next = page.next;
    if (next === null) break;
  }
  return { entries, next };
}

/** Everything the filter finds, newest first, up to `most`. */
export async function auditAll(
  db: Db,
  orgId: string,
  filter: AuditFilter,
  most: number,
): Promise<{ entries: AuditEntry[]; more: boolean }> {
  const entries: AuditEntry[] = [];
  let next: number | null = null;
  do {
    const page = await auditPage(db, orgId, next, [], filter);
    entries.push(...page.entries);
    next = page.next;
  } while (next !== null && entries.length < most);
  return { entries: entries.slice(0, most), more: next !== null || entries.length > most };
}

/** What the log can be filtered by: how many entries of each kind, and who did them. */
export async function auditFilters(db: Db, orgId: string) {
  const [kinds, people] = await Promise.all([
    db.query<Record<AuditKind, number>>(
      `SELECT ${auditKinds
        .map(
          (kind, at) =>
            `count(*) FILTER (WHERE l.action LIKE ANY($${String(at + 2)}::text[]))::int AS "${kind}"`,
        )
        .join(", ")} FROM audit_log l WHERE ${OURS}`,
      [orgId, ...auditKinds.map(patterns)],
    ),
    db.query<{ id: string; name: string }>(
      `SELECT DISTINCT p.id, p.name FROM audit_log l JOIN people p ON p.id = l.actor_id
        WHERE ${OURS} ORDER BY p.name, p.id`,
      [orgId],
    ),
  ]);
  return {
    kinds: auditKinds.map((id) => ({ id, count: kinds.rows[0]?.[id] ?? 0 })),
    people: people.rows,
  };
}

const patterns = (kind: AuditKind) =>
  AUDIT_KINDS[kind].map((start) => `${start.replaceAll("_", "\\_")}%`);

/** This organisation's entries, with l for the log and $1 for its id. */
const OURS = `(l.org_id = $1 OR (l.org_id IS NULL AND EXISTS (
  SELECT 1 FROM person_roles r WHERE r.person_id = l.actor_id AND r.org_id = $1)))`;

async function onePage(
  db: Db,
  orgId: string,
  before: number | null,
  size: number,
  without: readonly string[],
  { kind, by }: AuditFilter,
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
        AND ($5::text[] IS NULL OR l.action LIKE ANY($5::text[]))
        AND ($6::text IS NULL OR l.actor_id = $6::text) AND ${OURS}
      ORDER BY l.id DESC LIMIT $3`,
    [orgId, before, size + 1, without, kind ? patterns(kind) : null, by ?? null],
  );
  const page = rows.slice(0, size);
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
    next: rows.length > size ? Number(page.at(-1)?.id) : null,
  };
}

async function namesFor(db: Db, orgId: string, details: Detail[]): Promise<Names> {
  const ids = details
    .flatMap(({ person, from, to }) => [person, from, to].map(text))
    .filter(Boolean);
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

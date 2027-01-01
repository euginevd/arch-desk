import type { Feature } from "./features.ts";

// Who can do what (docs/security.md 2). Every route behind the web app names one of these, and
// the server checks it on every request against the roles in the database.
export const ROLES = [
  "requester",
  "sponsor",
  "analyst",
  "project_manager",
  "project_team",
  "delivery_lead",
  "named_architect",
  "lead_reviewer",
  "administrator",
] as const;
export type Role = (typeof ROLES)[number];
/** Roles with a switch of their own. While it's off, nobody has that role (workers.ts). */
export const ROLE_SWITCH: Partial<Record<Role, Feature>> = {
  analyst: "analyst",
  project_manager: "project-manager",
  delivery_lead: "delivery-lead",
};
/** What a reviewer can specialise in, shown beside their role. It opens their designs at that part. */
export const SPECIALTIES = ["security"] as const;
export type Specialty = (typeof SPECIALTIES)[number];
/** Everyone but the five who see requests and nothing else. */
const STAFF = ["project_team", "named_architect", "lead_reviewer", "administrator"] as const;

export const CAN = {
  "home.read": STAFF,
  // The early architecture check. Whose request it may be is in requests.ts.
  "requests.check": [
    ...(["requester", "sponsor", "analyst", "project_manager", "project_team"] as const),
    // To retire a system that's near its end, a lead reviewer raises it like anyone else.
    ...(["delivery_lead", "lead_reviewer"] as const),
  ],
  // A lead reviewer reads them all, and decides none.
  "requests.back": ["sponsor"],
  // The sponsor or the case's writer asks something, and whoever's request it is answers.
  "requests.message": [
    ...(["requester", "sponsor", "analyst", "project_team", "lead_reviewer"] as const),
    ...(["project_manager", "delivery_lead"] as const),
  ],
  // A reviewer reads the ones with a design to review. Which those are is in requests.ts.
  "requests.read": [
    ...(["requester", "sponsor", "analyst", "project_manager", "project_team"] as const),
    ...(["delivery_lead", "named_architect", "lead_reviewer"] as const),
  ],
  // The business case. A sponsor writes only for the requests they backed (cases.ts).
  "cases.write": ["analyst", "sponsor"],
  // Every backed request nobody is writing for yet.
  "cases.queue": ["analyst"],
  "cases.sign": ["sponsor"],
  // What comes after it: the approvals, and the business requirements (request-design.ts).
  "approvals.record": ["analyst", "sponsor", "project_manager", "delivery_lead"],
  // Running it once the money is approved, and building the signed design (delivery.ts).
  "projects.run": ["project_manager"],
  "builds.run": ["delivery_lead"],
  "builds.answer": ["project_team", "named_architect", "lead_reviewer"],
  "builds.link": ["project_team", "delivery_lead"],
  "requirements.write": ["analyst", "sponsor", "project_team"],
  // What was written to their own teams. A reviewer's work is on Home.
  "messages.read": ["project_team"],
  // What a project team and the reviewers write to each other on a design.
  "conversation.read": ["project_team", "named_architect", "lead_reviewer"],
  "conversation.write": ["project_team", "named_architect", "lead_reviewer"],
  "designs.read": ["project_team", "named_architect", "lead_reviewer"],
  // Where each undecided design is, who has it and why it went back. Never the design or its draft.
  "designs.progress": ["lead_reviewer"],
  "designs.submit": ["project_team"],
  // Giving a design to another reviewer. Whose it may be is in handovers.ts.
  "designs.hand-over": ["named_architect", "lead_reviewer"],
  // The blank documents people start from. They hold no rules and no work.
  "templates.read": STAFF,
  // A project team loads one for its own team, a reviewer for any. Whoever loads one submitted
  // it, so someone else signs it.
  "reviews.load": ["project_team", "named_architect", "lead_reviewer"],
  "reviews.carry-on": ["named_architect", "lead_reviewer"],
  "findings.claim-fixed": ["project_team"],
  "findings.ask": ["project_team", "named_architect", "lead_reviewer"],
  // One the agents didn't raise. It weighs on the decision like any other.
  "findings.add": ["named_architect", "lead_reviewer"],
  "findings.mark": ["named_architect", "lead_reviewer"],
  "findings.accept": ["named_architect", "lead_reviewer"],
  "threat-models.ask": ["named_architect", "lead_reviewer"],
  // The route also asks for the security specialty (threat-model-routes.ts).
  "threat-models.edit": ["named_architect", "lead_reviewer"],
  "systems.read": ["named_architect", "lead_reviewer"],
  "checkups.read": ["lead_reviewer"],
  "checkups.say": ["lead_reviewer"],
  "security-risks.read": ["named_architect", "lead_reviewer"],
  // What changed since the last version, and how the same gap was decided before.
  "briefs.read": ["named_architect", "lead_reviewer"],
  "decisions.edit": ["named_architect", "lead_reviewer"],
  "decisions.decide": ["named_architect", "lead_reviewer"],
  "decisions.read": ["named_architect", "lead_reviewer"],
  "conditions.read": ["named_architect", "lead_reviewer"],
  // The team that built it shows a condition is met. A reviewer confirms it, so no one does both.
  "conditions.evidence": ["project_team", "delivery_lead"],
  "conditions.close": ["named_architect", "lead_reviewer"],
  // Software Factory. Its routes answer only while it's on. Approving also takes the security
  // specialty, and nobody approves a build they started or run (factory.ts).
  "factory.read": ["delivery_lead", "named_architect", "lead_reviewer"],
  "factory.run": ["delivery_lead"],
  "factory.approve": ["named_architect", "lead_reviewer"],
  "factory.stop-all": ["delivery_lead", "named_architect", "lead_reviewer"],
  "exceptions.read": ["named_architect", "lead_reviewer"],
  "exceptions.ask-fix": ["named_architect", "lead_reviewer"],
  "exceptions.close": ["named_architect", "lead_reviewer"],
  "rules.read": ["project_team", "named_architect", "lead_reviewer", "administrator"],
  "rules.versions": ["lead_reviewer", "administrator"],
  "rules.sync": ["administrator"],
  // An admin can publish only the first version, to finish setup (rules-routes.ts).
  "rules.publish": ["lead_reviewer"],
  // Where the rules come from, and what else arch-desk is hooked up to.
  "connections.read": ["administrator"],
  "rules.connect": ["administrator"],
  "agents.read": ["named_architect", "lead_reviewer", "administrator"],
  // The words each agent is given. They'd help someone word a design to get past it.
  "agents.instructions": ["administrator"],
  "models.read": ["administrator"],
  "models.choose": ["administrator"],
  "models.test": ["administrator"],
  "models.budget": ["administrator"],
  // How arch-desk is running: its health, its alerts and what it cost lately.
  "overview.read": ["administrator"],
  "alerts.handle": ["administrator"],
  // The Security page, the first gate, and how sensitive a document may be.
  "guardrails.manage": ["administrator"],
  "audit.read": ["lead_reviewer"],
  // Go-live testing. Its routes answer only while go-live testing is on.
  "testing.read": ["project_team", "named_architect", "lead_reviewer"],
  "testing.connect": ["project_team", "named_architect", "lead_reviewer"],
  "testing.run": ["named_architect", "lead_reviewer"],
  // Every system, and the plan for them. Its routes answer only while Portfolio is on.
  "portfolio.read": ["named_architect", "lead_reviewer"],
  "portfolio.plan": ["named_architect", "lead_reviewer"],
  "portfolio.decide": ["named_architect", "lead_reviewer"],
  // Only the team that built the system says a fix is made.
  "testing.fix": ["project_team"],
  // Settings
  "workspace.manage": ["administrator"],
  "teams.manage": ["administrator"],
  "people.manage": ["administrator"],
  "models.manage": ["administrator"],
  // The assistant reads only what their roles let them.
  "desk.ask": STAFF,
  // What everyone can do, whatever their role.
  "own.workspace": ROLES,
  "own.passkeys": ROLES,
  "own.sign-in": ROLES,
  "own.emails": ROLES,
} as const satisfies Record<string, readonly Role[]>;
export type Action = keyof typeof CAN;

/** What only happens while Architecture is on: sending a design in, reviewing it and deciding. */
export const ARCHITECTURE: ReadonlySet<Action> = new Set<Action>([
  ...(["designs.submit", "reviews.load", "reviews.carry-on", "findings.ask"] as const),
  ...(["findings.add", "designs.hand-over"] as const),
  ...(["threat-models.ask", "decisions.edit", "decisions.decide"] as const),
]);

export const can = (roles: readonly Role[], action: Action): boolean =>
  (CAN[action] as readonly Role[]).some((role) => roles.includes(role));

/**
 * A reviewer or a lead reviewer. They open every team's designs, drafts included, and sign the
 * decisions.
 */
export const signs = ({ roles }: Pick<Worker, "roles">): boolean => can(roles, "decisions.decide");

/** Everything these roles can do. The web app shows its menu from this. */
export const allowed = (roles: readonly Role[]): Action[] =>
  (Object.keys(CAN) as Action[]).filter((action) => can(roles, action));

/** Each role in words, as Settings shows them. */
export const ROLE_WORDS: Record<Role, { name: string; does: string }> = {
  requester: {
    name: "Business requester",
    does: "Raises a request before a project starts, and sends it to a sponsor. Sees only their own",
  },
  sponsor: {
    name: "Executive sponsor",
    does: "Backs the requests sent to them, or doesn't, and signs their business cases. Can raise requests and write cases too",
  },
  analyst: {
    name: "Business analyst",
    does: "Writes the business case for a request once its sponsor backs it. Can raise requests too",
  },
  project_manager: {
    name: "Project manager",
    does: "Gets it ready once the money is approved: names the team, and records the signed plan and the money released",
  },
  project_team: {
    name: "Solution architect",
    does: "Asks for a review: submits a design, answers questions and fixes what's found",
  },
  delivery_lead: {
    name: "Delivery lead",
    does: "Builds the signed design, shows each condition is met, says when something changed and puts it live",
  },
  named_architect: {
    name: "Reviewer",
    does: "Reviews each design, then signs the decision or sends it back",
  },
  lead_reviewer: {
    name: "Lead reviewer",
    does: "Does all a reviewer does. Also publishes the rules, reads the audit log and exports the records",
  },
  administrator: {
    name: "Admin",
    does: "Runs people, connections, AI models, budget and safety settings. Sees no designs or decisions",
  },
};

/** The person as the web app sees them: one workspace, their roles in it, and their teams. */
export interface Worker {
  id: string;
  name: string;
  email: string;
  orgId: string;
  orgName: string;
  roles: readonly Role[];
  /** What they specialise in as a reviewer. */
  specialties: readonly Specialty[];
  teams: readonly { id: string; name: string }[];
  /** Every feature that's on (features.ts). */
  features: readonly Feature[];
  /** They sign in with their work login, and their roles come from it. Else, a passkey. */
  workLogin: boolean;
  /** The fingerprint of the organisation's logo, or null when it has none. */
  logo: string | null;
  /** They want emails about designs. */
  emails: boolean;
  /** An admin has said what the company is called. */
  named: boolean;
}

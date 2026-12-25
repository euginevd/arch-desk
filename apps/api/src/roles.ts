import type { Feature } from "./features.ts";

// Who can do what (docs/security.md 2). Every route behind the web app names one of these, and
// the server checks it on every request against the roles in the database.
export const ROLES = [
  "project_team",
  "reviewer",
  "named_architect",
  "lead_reviewer",
  "administrator",
  // The old roles, below. Nobody new gets one.
  "chief_architect",
  "operator",
  "rules_owner",
  "risk_audit",
] as const;
export type Role = (typeof ROLES)[number];

/**
 * Roles from before there were four. Nobody can be given one, and whoever holds one can do what it
 * always let them, until an admin picks one of the four. Moving them by itself would let an old
 * architect sign, or an old operator change people, without anyone deciding it.
 */
export const OLD_ROLES: ReadonlySet<Role> = new Set<Role>([
  ...(["reviewer", "chief_architect", "operator", "rules_owner", "risk_audit"] as const),
]);

export const CAN = {
  "home.read": ROLES,
  // What was written to their own teams. A named architect's work is on Home.
  "messages.read": ["project_team"],
  // What a project team and the architects write to each other on a design.
  "conversation.read": ["project_team", "reviewer", "named_architect", "lead_reviewer"],
  "conversation.write": ["project_team", "reviewer", "named_architect", "lead_reviewer"],
  "designs.read": ["project_team", "reviewer", "named_architect", "lead_reviewer"],
  // Where each undecided design is, who has it and why it went back. Never the design or its draft.
  "designs.progress": ["lead_reviewer", "chief_architect"],
  "designs.submit": ["project_team"],
  // The blank documents people start from. They hold no rules and no work.
  "templates.read": ROLES,
  // A project team loads one for its own team, a named architect for any. Whoever loads one submitted
  // it, so someone else signs it.
  "reviews.load": ["project_team", "named_architect", "lead_reviewer"],
  "reviews.carry-on": ["named_architect", "lead_reviewer"],
  "findings.claim-fixed": ["project_team"],
  "findings.ask": ["project_team", "reviewer", "named_architect", "lead_reviewer"],
  // One the agents didn't raise. It weighs on the decision like any other.
  "findings.add": ["reviewer", "named_architect", "lead_reviewer"],
  "findings.mark": ["named_architect", "lead_reviewer"],
  "findings.accept": ["named_architect", "lead_reviewer"],
  "threat-models.ask": ["named_architect", "lead_reviewer"],
  // What changed since the last version, and how the same gap was decided before.
  "briefs.read": ["reviewer", "named_architect", "lead_reviewer"],
  // What a reviewer thinks it should come to. It decides nothing.
  "decisions.recommend": ["reviewer", "named_architect", "lead_reviewer"],
  "decisions.edit": ["named_architect", "lead_reviewer"],
  "decisions.decide": ["named_architect", "lead_reviewer"],
  // An old architect, and risk and audit, open only what's signed.
  "decisions.read": [
    "reviewer",
    "named_architect",
    "lead_reviewer",
    "risk_audit",
    "chief_architect",
  ],
  "conditions.read": [
    "reviewer",
    "named_architect",
    "lead_reviewer",
    "risk_audit",
    "chief_architect",
  ],
  // The team that built it shows a condition is met. A named architect confirms it, so no one does both.
  "conditions.evidence": ["project_team"],
  "conditions.close": ["named_architect", "lead_reviewer"],
  "exceptions.read": [
    "reviewer",
    "named_architect",
    "lead_reviewer",
    "risk_audit",
    "chief_architect",
  ],
  "exceptions.ask-fix": ["named_architect", "lead_reviewer"],
  "exceptions.close": ["named_architect", "lead_reviewer"],
  "rules.read": [
    ...(["project_team", "reviewer", "named_architect", "lead_reviewer", "rules_owner"] as const),
    ...(["chief_architect", "administrator", "operator"] as const),
  ],
  "rules.versions": ["rules_owner", "lead_reviewer", "chief_architect", "administrator"],
  "rules.sync": ["rules_owner", "administrator"],
  // An admin can publish only the first version, to finish setup (rules-routes.ts).
  "rules.publish": ["rules_owner", "lead_reviewer", "chief_architect"],
  // Where the rules come from, and what else arch-desk is hooked up to.
  "connections.read": ["rules_owner", "administrator"],
  "rules.connect": ["administrator"],
  "agents.read": ["reviewer", "named_architect", "lead_reviewer", "administrator", "operator"],
  // The words each agent is given. They'd help someone word a design to get past it.
  "agents.instructions": ["administrator", "operator"],
  "models.read": ["administrator", "operator"],
  "models.choose": ["administrator", "operator"],
  "models.test": ["administrator", "operator"],
  "models.budget": ["administrator", "operator"],
  // How arch-desk is running: its health, its alerts and what it cost lately.
  "overview.read": ["administrator", "operator"],
  "alerts.handle": ["administrator", "operator"],
  // The Security page, the first gate, and how sensitive a document may be.
  "guardrails.manage": ["administrator", "operator"],
  "audit.read": ["risk_audit", "lead_reviewer", "chief_architect"],
  // Go-live testing. Its routes answer only while Assurance Team is on.
  "testing.read": ["project_team", "named_architect", "lead_reviewer"],
  "testing.connect": ["project_team", "named_architect", "lead_reviewer"],
  "testing.run": ["named_architect", "lead_reviewer"],
  // Every system, and the plan for them. Its routes answer only while Portfolio Team is on.
  "portfolio.read": ["named_architect", "lead_reviewer"],
  "portfolio.plan": ["named_architect", "lead_reviewer"],
  "portfolio.decide": ["named_architect", "lead_reviewer"],
  // Only the team that built the system says a fix is made.
  "testing.fix": ["project_team"],
  // Settings
  "workspace.manage": ["administrator"],
  "teams.manage": ["administrator"],
  "people.manage": ["administrator"],
  "models.manage": ["administrator", "operator"],
  // What everyone can do, whatever their role. The assistant reads only what their roles let them.
  "desk.ask": ROLES,
  "own.workspace": ROLES,
  "own.passkeys": ROLES,
  "own.sign-in": ROLES,
} as const satisfies Record<string, readonly Role[]>;
export type Action = keyof typeof CAN;

/** What only happens while Architecture is on: sending a design in, reviewing it and deciding. */
export const ARCHITECTURE: ReadonlySet<Action> = new Set<Action>([
  ...(["designs.submit", "reviews.load", "reviews.carry-on", "findings.ask"] as const),
  ...(["findings.add", "decisions.recommend"] as const),
  ...(["threat-models.ask", "decisions.edit", "decisions.decide"] as const),
]);

export const can = (roles: readonly Role[], action: Action): boolean =>
  (CAN[action] as readonly Role[]).some((role) => roles.includes(role));

/** They open every team's designs, drafts included, and see what an architect sees on each. */
export const reviews = (worker: Pick<Worker, "roles">): boolean =>
  worker.roles.includes("reviewer") || signs(worker);

/** They sign decisions: a reviewer or a lead reviewer. */
export const signs = ({ roles }: Pick<Worker, "roles">): boolean => can(roles, "decisions.decide");

/** Everything these roles can do. The web app shows its menu from this. */
export const allowed = (roles: readonly Role[]): Action[] =>
  (Object.keys(CAN) as Action[]).filter((action) => can(roles, action));

/** Each role in words, as Settings shows them. */
export const ROLE_WORDS: Record<Role, { name: string; does: string }> = {
  project_team: {
    name: "Requester",
    does: "Asks for a review: submits a design, answers questions and fixes what's found",
  },
  named_architect: {
    name: "Reviewer",
    does: "Reviews each design, then signs the decision or sends it back",
  },
  lead_reviewer: {
    name: "Lead Reviewer",
    does: "Does all a reviewer does. Also publishes the rules, reads the audit log and exports the records",
  },
  administrator: {
    name: "Admin",
    does: "Runs people, connections, AI models, budget and safety settings. Sees no designs or decisions",
  },
  reviewer: {
    name: "Reviewing architect (old)",
    does: "Reads designs, adds findings and recommends a decision",
  },
  chief_architect: {
    name: "Architect (old)",
    does: "Publishes the rules, and oversees decisions and exceptions",
  },
  operator: { name: "Operator (old)", does: "Runs models, costs and guardrails" },
  rules_owner: {
    name: "Rules owner (old)",
    does: "Changes the rules, then checks and publishes them",
  },
  risk_audit: { name: "Risk and audit (old)", does: "Reads signed records and the audit log" },
};

/** The person as the web app sees them: one workspace, their roles in it, and their teams. */
export interface Worker {
  id: string;
  name: string;
  email: string;
  orgId: string;
  orgName: string;
  roles: readonly Role[];
  teams: readonly { id: string; name: string }[];
  /** Every feature that's on (features.ts). */
  features: readonly Feature[];
  /** They sign in with their work login, and their roles come from it. Else, a passkey. */
  workLogin: boolean;
  /** The fingerprint of the organisation's logo, or null when it has none. */
  logo: string | null;
  /** An admin has said what the company is called. */
  named: boolean;
}

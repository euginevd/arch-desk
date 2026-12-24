import type { Feature } from "./catalogue.ts";

// Who can do what (docs/security.md 2). Every route behind the web app names one of these, and
// the server checks it on every request against the roles in the database.
export const ROLES = [
  "project_team",
  "reviewer",
  "named_architect",
  "chief_architect",
  "administrator",
  "operator",
  // Not offered any more (PeopleSection.tsx). Whoever has one keeps it.
  "rules_owner",
  "risk_audit",
] as const;
export type Role = (typeof ROLES)[number];

export const CAN = {
  "home.read": ROLES,
  // What was written to their own teams. A named architect's work is on Home.
  "messages.read": ["project_team"],
  // What a project team and the architects write to each other on a design.
  "conversation.read": ["project_team", "reviewer", "named_architect"],
  "conversation.write": ["project_team", "reviewer", "named_architect"],
  "designs.read": ["project_team", "reviewer", "named_architect"],
  // Where each undecided design is, who has it and why it went back. Never the design or its draft.
  "designs.progress": ["chief_architect"],
  "designs.submit": ["project_team"],
  // The blank documents people start from. They hold no rules and no work.
  "templates.read": ROLES,
  // A project team loads one for its own team, a named architect for any. Whoever loads one submitted
  // it, so someone else signs it.
  "reviews.load": ["project_team", "named_architect"],
  "reviews.carry-on": ["named_architect"],
  "findings.claim-fixed": ["project_team"],
  "findings.ask": ["project_team", "reviewer", "named_architect"],
  // One the agents didn't raise. It weighs on the decision like any other.
  "findings.add": ["reviewer", "named_architect"],
  "findings.mark": ["named_architect"],
  "findings.accept": ["named_architect"],
  "threat-models.ask": ["named_architect"],
  // What changed since the last version, and how the same gap was decided before.
  "briefs.read": ["reviewer", "named_architect"],
  // What a reviewer thinks it should come to. It decides nothing.
  "decisions.recommend": ["reviewer", "named_architect"],
  "decisions.edit": ["named_architect"],
  "decisions.decide": ["named_architect"],
  // The chief architect and risk and audit open only what's signed.
  "decisions.read": ["reviewer", "named_architect", "risk_audit", "chief_architect"],
  "conditions.read": ["reviewer", "named_architect", "risk_audit", "chief_architect"],
  // The team that built it shows a condition is met. A named architect confirms it, so no one does both.
  "conditions.evidence": ["project_team"],
  "conditions.close": ["named_architect"],
  "exceptions.read": ["reviewer", "named_architect", "risk_audit", "chief_architect"],
  "exceptions.ask-fix": ["named_architect"],
  "exceptions.close": ["named_architect"],
  "rules.read": [
    ...(["project_team", "reviewer", "named_architect", "rules_owner"] as const),
    ...(["chief_architect", "administrator", "operator"] as const),
  ],
  "rules.versions": ["rules_owner", "chief_architect", "administrator"],
  "rules.sync": ["rules_owner", "administrator"],
  // An admin can publish only the first version, to finish setup (rules-routes.ts).
  "rules.publish": ["rules_owner", "chief_architect"],
  // Where the rules come from, and what else arch-desk is hooked up to.
  "connections.read": ["rules_owner", "administrator"],
  "rules.connect": ["administrator"],
  "agents.read": ["reviewer", "named_architect", "operator"],
  // The words each agent is given. They'd help someone word a design to get past it.
  "agents.instructions": ["operator"],
  "models.read": ["operator"],
  "models.choose": ["operator"],
  "models.test": ["operator"],
  "models.budget": ["operator"],
  // How arch-desk is running: its health, its alerts and what it cost lately.
  "overview.read": ["administrator", "operator"],
  "alerts.handle": ["administrator", "operator"],
  // The Security page, the first gate, and how sensitive a document may be.
  "guardrails.manage": ["operator"],
  "audit.read": ["risk_audit", "chief_architect"],
  // Go-live testing. Its routes answer only while Assurance Team is on.
  "testing.read": ["project_team", "named_architect"],
  "testing.connect": ["project_team", "named_architect"],
  "testing.run": ["named_architect"],
  // Every system, and the plan for them. Its routes answer only while Portfolio Team is on.
  "portfolio.read": ["named_architect"],
  "portfolio.plan": ["named_architect"],
  "portfolio.decide": ["named_architect"],
  // Only the team that built the system says a fix is made.
  "testing.fix": ["project_team"],
  // Settings
  "workspace.manage": ["administrator"],
  "teams.manage": ["administrator"],
  "people.manage": ["administrator"],
  "models.manage": ["operator"],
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
  worker.roles.includes("reviewer") || worker.roles.includes("named_architect");

/** Everything these roles can do. The web app shows its menu from this. */
export const allowed = (roles: readonly Role[]): Action[] =>
  (Object.keys(CAN) as Action[]).filter((action) => can(roles, action));

/** Each role in words, as Settings shows them. */
export const ROLE_WORDS: Record<Role, { name: string; does: string }> = {
  project_team: {
    name: "Requester",
    does: "Asks for a review: submits a design, answers questions and fixes what's found",
  },
  reviewer: {
    name: "Reviewing architect",
    does: "Reads designs, adds findings and recommends a decision",
  },
  named_architect: {
    name: "Reviewer",
    does: "Reviews each design, then signs the decision or sends it back",
  },
  rules_owner: { name: "Rules owner", does: "Changes the rules, then checks and publishes them" },
  risk_audit: { name: "Risk and audit", does: "Reads signed records and the audit log" },
  chief_architect: {
    name: "Architect",
    does: "Owns Governance: publishes the rules, and oversees decisions and exceptions",
  },
  administrator: {
    name: "Admin",
    does: "Runs Platform: connections, sign-in and people",
  },
  operator: {
    name: "Operator",
    does: "Runs AI operations: models, costs and guardrails",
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
  teams: readonly { id: string; name: string }[];
  /** The add-on teams that are switched on. */
  features: readonly Feature[];
  /** They sign in with their work login, and their roles come from it. Else, a passkey. */
  workLogin: boolean;
  /** The fingerprint of the organisation's logo, or null when it has none. */
  logo: string | null;
  /** An admin has said what the company is called. */
  named: boolean;
}

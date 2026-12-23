// Who can do what (docs/security.md 2). Every route behind the web app names one of these, and
// the server checks it on every request against the roles in the database.
export const ROLES = [
  "project_team",
  "named_architect",
  "rules_owner",
  "risk_audit",
  "administrator",
] as const;
export type Role = (typeof ROLES)[number];

export const CAN = {
  "home.read": ROLES,
  "designs.read": ["project_team", "named_architect"],
  "designs.submit": ["project_team"],
  "reviews.carry-on": ["named_architect"],
  "findings.claim-fixed": ["project_team"],
  "findings.ask": ["project_team", "named_architect"],
  "findings.mark": ["named_architect"],
  "findings.accept": ["named_architect"],
  "decisions.edit": ["named_architect"],
  "decisions.decide": ["named_architect"],
  "decisions.read": ["named_architect", "risk_audit"],
  "exceptions.read": ["named_architect", "risk_audit"],
  "exceptions.ask-fix": ["named_architect"],
  "rules.read": ["project_team", "named_architect", "rules_owner"],
  "rules.versions": ["rules_owner", "administrator"],
  "rules.sync": ["rules_owner", "administrator"],
  "rules.publish": ["rules_owner"],
  "rules.connect": ["administrator"],
  "audit.read": ["risk_audit", "administrator"],
} as const satisfies Record<string, readonly Role[]>;
export type Action = keyof typeof CAN;

export const can = (roles: readonly Role[], action: Action): boolean =>
  (CAN[action] as readonly Role[]).some((role) => roles.includes(role));

/** The person as the web app sees them: one workspace, their roles in it, and their teams. */
export interface Worker {
  id: string;
  name: string;
  email: string;
  orgId: string;
  orgName: string;
  roles: readonly Role[];
  teams: readonly { id: string; name: string }[];
}

import type { Me } from "./api";

// The three ways in: one app and one sign-in page, with a portal for each kind of work. What someone
// can do comes from their roles, and the server checks it. A portal only decides what the menu shows.
export const PORTALS = {
  requester: {
    name: "Requester portal",
    /** Where it opens. */
    page: "requester",
    line: "Submit your design and follow its review through to a decision.",
    /** Who signs in with one click in a demo, one for each role (apps/api/src/accounts.ts). */
    demo: ["project-team"],
  },
  /** The reviewers' (named_architect). Its id and address are from before it was renamed. */
  architect: {
    name: "Reviewer portal",
    page: "home",
    line: "Five AI architecture reviewers assess the design. You make the decision.",
    demo: ["named-architect"],
  },
  admin: {
    name: "Admin portal",
    page: "overview",
    line: "See how each reviewer performs, what it costs and how it is governed.",
    demo: ["chief-architect", "administrator", "operator"],
  },
} as const;
export type PortalId = keyof typeof PORTALS;

export const PORTAL_IDS = Object.keys(PORTALS) as PortalId[];

const ROLES: Record<PortalId, readonly string[]> = {
  requester: ["project_team"],
  architect: ["named_architect", "reviewer"],
  admin: ["chief_architect", "administrator", "operator", "rules_owner", "risk_audit"],
};

/** The portals someone's roles open. Most people have one. */
export const portalsOf = (me: Me): PortalId[] =>
  PORTAL_IDS.filter((id) => ROLES[id].some((role) => me.roles.includes(role)));

/** The portal that opens at a page. Before sign-in, any other page shows the reviewers'. */
export const portalAt = (page: string): PortalId =>
  PORTAL_IDS.find((id) => PORTALS[id].page === page) ?? "architect";

/**
 * The portal whose sign-in page this address is, when it isn't one of theirs. A portal's door never
 * opens another one. An address that names no page isn't a door, so it opens their own.
 */
export function anotherDoor(me: Me, hash: string): PortalId | null {
  const at = PORTAL_IDS.find((id) => hash.replace(/^#?\/*/, "") === PORTALS[id].page);
  return at && !portalsOf(me).includes(at) ? at : null;
}

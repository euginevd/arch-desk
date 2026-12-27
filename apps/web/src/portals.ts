import type { Me } from "./api";

// The three ways in: one app and one sign-in page, with a portal for each kind of work. What someone
// can do comes from their roles, and the server checks it. A portal only decides what the menu shows.
export const PORTALS = {
  requester: {
    name: "Requester portal",
    /** Its address. What's after the # is the page in it. */
    path: "/requester",
    /** Where it opens. */
    page: "requester",
    line: "Ask for a change, back it, design it and build it, and see where each one is.",
    /** Who signs in with one click in a demo, one for each role (apps/api/src/accounts.ts). */
    demo: [
      ...(["requester", "sponsor", "analyst"] as const),
      ...(["project-manager", "project-team", "delivery-lead"] as const),
    ],
  },
  /** The reviewers' (named_architect) and the lead reviewers'. Its id and first page are from before it was renamed. */
  architect: {
    name: "Reviewer portal",
    path: "/reviewer",
    page: "home",
    line: "Five AI architecture reviewers assess the design. You make the decision.",
    demo: ["named-architect", "chief-architect"],
  },
  admin: {
    name: "Admin portal",
    path: "/admin",
    page: "overview",
    line: "Run the platform: people, connections, and the AI reviewers and what they cost.",
    demo: ["administrator"],
  },
} as const;
export type PortalId = keyof typeof PORTALS;

export const PORTAL_IDS = Object.keys(PORTALS) as PortalId[];

const ROLES: Record<PortalId, readonly string[]> = {
  requester: [
    "project_team",
    "requester",
    "sponsor",
    "analyst",
    "project_manager",
    "delivery_lead",
  ],
  architect: ["named_architect", "lead_reviewer"],
  admin: ["administrator"],
};

/** The portals someone's roles open. Most people have one. */
export const portalsOf = (me: Me): PortalId[] =>
  PORTAL_IDS.filter((id) => ROLES[id].some((role) => me.roles.includes(role)));

/** The portal at this path, such as /admin. */
export const portalOn = (path: string): PortalId | undefined =>
  PORTAL_IDS.find((id) => PORTALS[id].path === path.replace(/\/$/, ""));

/** The portal that opens at a page. Any other page is in the one at this path, or the reviewers'. */
export const portalAt = (page: string, path = window.location.pathname): PortalId =>
  PORTAL_IDS.find((id) => PORTALS[id].page === page) ?? portalOn(path) ?? "architect";

/**
 * The portal whose sign-in page this address is, when it isn't one of theirs. A portal's door never
 * opens another one. An address that names no page isn't a door, so it opens their own.
 */
export function anotherDoor(me: Me, { pathname, hash }: Location): PortalId | null {
  const page = hash.replace(/^#?\/*/, "");
  const at = page ? PORTAL_IDS.find((id) => page === PORTALS[id].page) : portalOn(pathname);
  return at && !portalsOf(me).includes(at) ? at : null;
}

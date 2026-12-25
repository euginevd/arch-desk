import { Bot, Building2, LayoutDashboard, type LucideIcon, Scale } from "lucide-react";
import type { Me } from "./api";
import type { PortalId } from "./portals";
import { parseRoute, type Route } from "./route";

// The parts of a menu that have several pages, with those pages in a bar under it. The Admin portal is
// all sections: Overview, Platform and AI operations. The Reviewer portal has one, Governance, for a
// lead reviewer, after the pages in menu.ts.

export interface AdminPage {
  label: string;
  /** Its address: the page, then what's after it. */
  at: readonly [page: string, ...path: string[]];
  /** The action that shows it. The server checks each request too. */
  needs: string;
  /** The feature it belongs to. It goes while that's off. */
  feature?: string;
  /** Only where features can be switched in the app. */
  switches?: true;
}
export interface AdminSection {
  id: string;
  label: string;
  icon: LucideIcon;
  pages: readonly AdminPage[];
}

const SECTIONS: readonly AdminSection[] = [
  {
    id: "overview",
    label: "Overview",
    icon: LayoutDashboard,
    pages: [{ label: "Overview", at: ["overview"], needs: "overview.read" }],
  },
  {
    id: "platform",
    label: "Platform",
    icon: Building2,
    pages: [
      { label: "Features", at: ["settings", "features"], needs: "teams.manage", switches: true },
      { label: "People and roles", at: ["settings", "people"], needs: "people.manage" },
      { label: "Connections", at: ["connections"], needs: "connections.read" },
      {
        label: "Sent emails",
        at: ["settings", "emails"],
        needs: "workspace.manage",
        feature: "emails",
      },
      { label: "Workspace", at: ["settings", "workspace"], needs: "workspace.manage" },
    ],
  },
  {
    id: "ai",
    label: "AI operations",
    icon: Bot,
    pages: [
      { label: "Agents", at: ["agents"], needs: "agents.read" },
      { label: "AI model", at: ["settings", "model"], needs: "models.manage" },
      { label: "Evaluations", at: ["agents", "scores"], needs: "agents.read" },
      {
        label: "Model choice",
        at: ["agents", "models"],
        needs: "agents.read",
        feature: "model-choice",
      },
      { label: "Security", at: ["security"], needs: "guardrails.manage" },
      { label: "Cost", at: ["agents", "cost"], needs: "models.budget" },
    ],
  },
];

/** Decisions is on the menu beside it (menu.ts), so it isn't here too. */
const GOVERNANCE: AdminSection = {
  id: "governance",
  label: "Governance",
  icon: Scale,
  pages: [
    { label: "Overview", at: ["governance"], needs: "audit.read" },
    { label: "Rules", at: ["standards"], needs: "rules.publish" },
    { label: "Audit log", at: ["audit"], needs: "audit.read" },
  ],
};

/** A portal's sections, for this person. */
export const sectionsIn = (portal: PortalId, me: Me): AdminSection[] =>
  portal === "admin" ? adminSections(me) : portal === "architect" ? opened([GOVERNANCE], me) : [];

/** What this person can open in the Admin portal. */
export const adminSections = (me: Me): AdminSection[] => opened(SECTIONS, me);

/** Only the pages they can open, and only the sections with something in them. */
const opened = (sections: readonly AdminSection[], me: Me): AdminSection[] =>
  sections
    .map((section) => ({
      ...section,
      pages: section.pages.filter(
        (page) =>
          me.can.includes(page.needs) &&
          (!page.switches || me.featuresPage) &&
          (!page.feature || me.features.includes(page.feature)),
      ),
    }))
    .filter((section) => section.pages.length > 0);

/** An address in the Admin portal, or undefined when this person can't open it. */
export const reach = (me: Me, to: string): string | undefined =>
  adminPlace(adminSections(me), parseRoute(to)) ? to : undefined;

/** The section and page an address belongs to: the longest address that starts it. */
export function adminPlace(sections: readonly AdminSection[], { page, path }: Route) {
  const parts = [page, ...path];
  return sections
    .flatMap((section) => section.pages.map((each) => ({ section, page: each })))
    .filter((each) => each.page.at.every((part, i) => parts[i] === part))
    .sort((a, b) => b.page.at.length - a.page.at.length)[0];
}

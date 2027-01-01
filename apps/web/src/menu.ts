import {
  BookOpen,
  ClipboardCheck,
  FileText,
  FlaskConical,
  Hammer,
  House,
  Lightbulb,
  LayoutDashboard,
  Map as MapIcon,
  type LucideIcon,
  Plug,
  Scale,
  ScrollText,
  Server,
  ShieldCheck,
  ShieldAlert,
  UsersRound,
} from "lucide-react";
import type { ComponentType } from "react";
import { sectionsIn } from "./admin";
import type { Api, Me, Unread } from "./api";
import { AgentsPage } from "./pages/AgentsPage";
import { AuditPage } from "./pages/AuditPage";
import { ConnectionsPage } from "./pages/ConnectionsPage";
import { DecisionsPage } from "./pages/DecisionsPage";
import { DesignsPage } from "./pages/DesignsPage";
import { GoLivePage } from "./pages/GoLivePage";
import { GovernancePage } from "./pages/GovernancePage";
import { HomePage } from "./pages/HomePage";
import { EarlyChecksPage } from "./pages/EarlyChecksPage";
import { LibraryPage } from "./pages/LibraryPage";
import { OverviewPage } from "./pages/OverviewPage";
import { PasskeysPage } from "./pages/PasskeysPage";
import { PortfolioPage } from "./pages/PortfolioPage";
import { RequesterPage } from "./pages/RequesterPage";
import { RequestsPage } from "./pages/RequestsPage";
import { SecurityPage } from "./pages/SecurityPage";
import { BuildsPage } from "./pages/BuildsPage";
import { SecurityRisksPage } from "./pages/SecurityRisksPage";
import { SettingsPage } from "./pages/SettingsPage";
import { StandardsPage } from "./pages/StandardsPage";
import { SystemsPage } from "./pages/SystemsPage";
import { onlyRequests, seesRequests } from "./pages/early-check/words";
import { sectionsFor } from "./pages/settings/sections";
import { type PortalId, PORTALS, portalsOf } from "./portals";

// The pages, and who sees each one. To add a page, write its file in pages/ and add an entry here.
// This only decides what shows: the server checks every request against the person's roles.

export interface PageProps {
  api: Api;
  me: Me;
  /** What's after the page in the address: #/designs/<id> gives ["<id>"]. */
  path: readonly string[];
  /** Reads the person again, after a change to their name, company, teams or roles. */
  refresh: () => Promise<void>;
  /** Opens Ask the desk with this question already asked. Not there while the desk is off. */
  onAsk: ((question: string) => void) | undefined;
  /** What a reviewer wrote to a project team that this person hasn't read. */
  unread: readonly Unread[];
  /** They've read some, so that's out of date. */
  onRead: () => void;
}

export interface Page {
  /** Its address: #/<id>. */
  id: string;
  label: string;
  shows: (me: Me) => boolean;
  /** The portals it's in. A page in more than one stays in the portal that's open. */
  portals: readonly PortalId[];
  /** The portals whose menu has it. Search and links reach the rest. */
  bar: readonly PortalId[];
  /** The product it belongs to. It leaves the menu while that's off, and links still open it. */
  product?: string;
  Page: ComponentType<PageProps>;
}

const can = (action: string) => (me: Me) => me.can.includes(action);
/** Their roles open the portal, and let them do what the page needs. */
const opens = (portal: PortalId, action?: string) => (me: Me) =>
  portalsOf(me).includes(portal) && (!action || me.can.includes(action));

export const MENU: readonly (Page & { icon: LucideIcon })[] = [
  {
    id: "requester",
    label: "Home",
    portals: ["requester"],
    bar: ["requester"],
    icon: House,
    shows: opens("requester"),
    Page: RequesterPage,
  },
  {
    id: "requests",
    label: "Designs",
    portals: ["requester"],
    bar: ["requester"],
    icon: FileText,
    product: "architecture-team",
    shows: opens("requester", "designs.read"),
    Page: RequestsPage,
  },
  {
    id: "home",
    label: "Home",
    portals: ["architect"],
    bar: ["architect"],
    icon: House,
    shows: opens("architect", "designs.read"),
    Page: HomePage,
  },
  {
    id: "early-checks",
    label: "Requests",
    portals: ["requester", "architect"],
    bar: ["requester", "architect"],
    icon: Lightbulb,
    shows: seesRequests,
    Page: EarlyChecksPage,
  },
  {
    id: "designs",
    label: "Reviews",
    portals: ["architect"],
    bar: ["architect"],
    icon: FileText,
    product: "architecture-team",
    shows: opens("architect", "designs.read"),
    Page: DesignsPage,
  },
  {
    id: "decisions",
    label: "Decisions",
    portals: ["architect"],
    bar: ["architect"],
    icon: ClipboardCheck,
    product: "architecture-team",
    shows: can("decisions.read"),
    Page: DecisionsPage,
  },
  // For a reviewer who specialises in security.
  {
    id: "security-risks",
    label: "Security risks",
    portals: ["architect"],
    bar: ["architect"],
    icon: ShieldAlert,
    shows: (me) =>
      opens("architect", "security-risks.read")(me) &&
      me.specialties.includes("security") &&
      me.features.includes("threat-models"),
    Page: SecurityRisksPage,
  },
  {
    id: "builds",
    label: "Builds",
    portals: ["architect"],
    bar: ["architect"],
    icon: Hammer,
    shows: (me) =>
      opens("architect", "factory.read")(me) && me.features.includes("software-factory"),
    Page: BuildsPage,
  },
  // Each add-on team brings its own item while an admin has it switched on.
  {
    id: "go-live",
    label: "AI testing",
    portals: ["architect"],
    bar: ["architect"],
    icon: FlaskConical,
    shows: (me) => opens("architect", "testing.read")(me) && me.features.includes("assurance-team"),
    Page: GoLivePage,
  },
  {
    id: "systems",
    label: "Systems",
    portals: ["architect"],
    bar: ["architect"],
    icon: Server,
    shows: (me) => opens("architect", "systems.read")(me) && me.features.includes("systems"),
    Page: SystemsPage,
  },
  {
    id: "portfolio",
    label: "Portfolio",
    portals: ["architect"],
    bar: ["architect"],
    icon: MapIcon,
    shows: (me) =>
      opens("architect", "portfolio.read")(me) && me.features.includes("portfolio-team"),
    Page: PortfolioPage,
  },
  {
    id: "overview",
    label: "Overview",
    portals: ["admin"],
    bar: ["admin"],
    icon: LayoutDashboard,
    shows: opens("admin", "overview.read"),
    Page: OverviewPage,
  },
  {
    id: "agents",
    label: "Agents",
    portals: ["admin"],
    bar: ["admin"],
    icon: UsersRound,
    shows: opens("admin", "agents.read"),
    Page: AgentsPage,
  },
  {
    id: "governance",
    label: "Governance overview",
    portals: ["architect"],
    bar: [],
    icon: Scale,
    shows: opens("architect", "audit.read"),
    Page: GovernancePage,
  },
  {
    id: "standards",
    label: "Rules",
    portals: ["architect"],
    bar: [],
    icon: BookOpen,
    shows: can("rules.publish"),
    Page: StandardsPage,
  },
  {
    id: "connections",
    label: "Connections",
    portals: ["admin"],
    bar: [],
    icon: Plug,
    shows: opens("admin", "connections.read"),
    Page: ConnectionsPage,
  },
  {
    id: "security",
    label: "Security",
    portals: ["admin"],
    bar: ["admin"],
    icon: ShieldCheck,
    shows: opens("admin", "guardrails.manage"),
    Page: SecurityPage,
  },
  {
    id: "audit",
    label: "Audit",
    portals: ["architect"],
    bar: [],
    icon: ScrollText,
    shows: opens("architect", "audit.read"),
    Page: AuditPage,
  },
];

/** A portal's menu, for this person. */
export const barFor = (portal: PortalId, me: Me) =>
  MENU.filter(
    (page) =>
      page.bar.includes(portal) &&
      page.shows(me) &&
      // Someone who only checks requests has them as their Home already.
      (page.id !== "early-checks" || portal !== "requester" || !onlyRequests(me)) &&
      (!page.product || me.features.includes(page.product)),
  );

/** Where a portal opens for this person: the first thing on its menu. */
export function firstPage(portal: PortalId, me: Me): string {
  const [bar, section] = [barFor(portal, me)[0]?.id, sectionsIn(portal, me)[0]?.pages[0]?.at[0]];
  return bar ?? section ?? PORTALS[portal].page;
}

/** The Admin portal's pages that share one address. admin.ts puts each on the menu. */
export const SETTINGS: Page = {
  id: "settings",
  label: "Settings",
  portals: ["admin"],
  bar: [],
  shows: (me) => sectionsFor(me).length > 0,
  Page: SettingsPage,
};
export const PASSKEYS: Page = {
  id: "passkeys",
  label: "Manage passkeys",
  portals: ["requester", "architect", "admin"],
  bar: [],
  // Someone with a work login has none.
  shows: (me) => !me.workLogin,
  Page: PasskeysPage,
};

/** Everything a design is checked against, to read. It's under a person's name, not on a menu. */
export const LIBRARY: Page = {
  id: "library",
  label: "Architecture library",
  portals: ["requester", "architect", "admin"],
  bar: [],
  shows: can("rules.read"),
  Page: LibraryPage,
};

/** The page at an address, if this person can open it. */
export function pageFor(id: string, me: Me): Page | undefined {
  const page = [...MENU, SETTINGS, PASSKEYS, LIBRARY].find(
    (each) => each.id === id && each.shows(me),
  );
  // A link to a rule opens it in the library for whoever doesn't look after the rules.
  return page ?? (id === "standards" && LIBRARY.shows(me) ? LIBRARY : undefined);
}

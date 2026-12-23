import {
  BookOpen,
  ClipboardCheck,
  FileText,
  FlaskConical,
  House,
  LayoutDashboard,
  Mail,
  Map as MapIcon,
  type LucideIcon,
  ScrollText,
  ShieldCheck,
  UsersRound,
} from "lucide-react";
import type { ComponentType } from "react";
import type { Api, Me } from "./api";
import { AgentsPage } from "./pages/AgentsPage";
import { AuditPage } from "./pages/AuditPage";
import { DecisionsPage } from "./pages/DecisionsPage";
import { DesignsPage } from "./pages/DesignsPage";
import { HomePage } from "./pages/HomePage";
import { MessagesPage } from "./pages/MessagesPage";
import { OverviewPage } from "./pages/OverviewPage";
import { PasskeysPage } from "./pages/PasskeysPage";
import { PortfolioPage } from "./pages/PortfolioPage";
import { RequesterPage } from "./pages/RequesterPage";
import { RequestsPage } from "./pages/RequestsPage";
import { SecurityPage } from "./pages/SecurityPage";
import { SettingsPage } from "./pages/SettingsPage";
import { StandardsPage } from "./pages/StandardsPage";
import { sectionsFor } from "./pages/settings/sections";
import { TestingPage } from "./pages/TestingPage";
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
  /** Opens Ask the desk with this question already asked. */
  onAsk: (question: string) => void;
  /** They've read some messages, so the count on the menu is out of date. */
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
    id: "messages",
    label: "Messages",
    portals: ["requester"],
    bar: [],
    icon: Mail,
    shows: opens("requester"),
    Page: MessagesPage,
  },
  {
    id: "requests",
    label: "Designs",
    portals: ["requester"],
    bar: ["requester"],
    icon: FileText,
    shows: opens("requester"),
    Page: RequestsPage,
  },
  {
    id: "home",
    label: "Today",
    portals: ["architect"],
    bar: ["architect"],
    icon: House,
    shows: opens("architect"),
    Page: HomePage,
  },
  {
    id: "designs",
    label: "Designs",
    portals: ["architect"],
    bar: ["architect"],
    icon: FileText,
    shows: opens("architect", "designs.read"),
    Page: DesignsPage,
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
    shows: opens("admin", "workspace.manage"),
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
    id: "standards",
    label: "Standards",
    portals: ["requester", "architect", "admin"],
    bar: ["admin"],
    icon: BookOpen,
    shows: can("rules.read"),
    Page: StandardsPage,
  },
  {
    id: "security",
    label: "Security",
    portals: ["admin"],
    bar: ["admin"],
    icon: ShieldCheck,
    shows: opens("admin", "workspace.manage"),
    Page: SecurityPage,
  },
  {
    id: "audit",
    label: "Audit",
    portals: ["admin"],
    bar: ["admin"],
    icon: ScrollText,
    shows: opens("admin", "audit.read"),
    Page: AuditPage,
  },
  {
    id: "decisions",
    label: "Decisions",
    portals: ["architect", "admin"],
    bar: [],
    icon: ClipboardCheck,
    shows: can("decisions.read"),
    Page: DecisionsPage,
  },
  {
    id: "testing",
    label: "Go-live testing",
    portals: ["architect"],
    // Off the menu until the Assurance Team is built.
    bar: [],
    icon: FlaskConical,
    shows: (me) => opens("architect", "testing.read")(me) && me.features.includes("assurance-team"),
    Page: TestingPage,
  },
];

/** A portal's menu, for this person. */
export const barFor = (portal: PortalId, me: Me) =>
  MENU.filter((page) => page.bar.includes(portal) && page.shows(me));

/** Where a portal opens for this person: the first thing on its menu. */
export const firstPage = (portal: PortalId, me: Me): string =>
  barFor(portal, me)[0]?.id ?? PORTALS[portal].page;

/** Pages opened from the top right, not the menu. */
export const SETTINGS: Page = {
  id: "settings",
  label: "Settings",
  portals: ["admin"],
  bar: [],
  shows: (me) => sectionsFor(me).length > 0,
  Page: SettingsPage,
};
const PASSKEYS: Page = {
  id: "passkeys",
  label: "Your passkeys",
  portals: ["requester", "architect", "admin"],
  bar: [],
  // Someone with a work login has none.
  shows: (me) => !me.workLogin,
  Page: PasskeysPage,
};

/** The page at an address, if this person can open it. */
export const pageFor = (id: string, me: Me): Page | undefined =>
  [...MENU, SETTINGS, PASSKEYS].find((page) => page.id === id && page.shows(me));

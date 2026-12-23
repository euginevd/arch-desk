import {
  BookOpen,
  FileText,
  FlaskConical,
  House,
  LayoutDashboard,
  type LucideIcon,
  ShieldCheck,
  TextAlignStart,
  UsersRound,
} from "lucide-react";
import type { ComponentType } from "react";
import type { Api, Me } from "./api";
import { AgentsPage } from "./pages/AgentsPage";
import { DecisionsPage } from "./pages/DecisionsPage";
import { DesignsPage } from "./pages/DesignsPage";
import { HomePage } from "./pages/HomePage";
import { OverviewPage } from "./pages/OverviewPage";
import { PasskeysPage } from "./pages/PasskeysPage";
import { RequesterPage } from "./pages/RequesterPage";
import { RequestsPage } from "./pages/RequestsPage";
import { SettingsPage } from "./pages/SettingsPage";
import { StandardsPage } from "./pages/StandardsPage";
import { sectionsFor } from "./pages/settings/sections";
import { TestingPage } from "./pages/TestingPage";
import { type PortalId, portalsOf } from "./portals";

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
}

export interface Page {
  /** Its address: #/<id>. */
  id: string;
  label: string;
  shows: (me: Me) => boolean;
  /** The portals whose menu has it. A page in more than one stays in the portal that's open. */
  portals: readonly PortalId[];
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
    icon: House,
    shows: opens("requester"),
    Page: RequesterPage,
  },
  {
    id: "requests",
    label: "Your requests",
    portals: ["requester"],
    icon: FileText,
    shows: opens("requester"),
    Page: RequestsPage,
  },
  {
    id: "overview",
    label: "Overview",
    portals: ["admin"],
    icon: LayoutDashboard,
    shows: opens("admin"),
    Page: OverviewPage,
  },
  {
    id: "home",
    label: "Home",
    portals: ["architect"],
    icon: House,
    shows: opens("architect"),
    Page: HomePage,
  },
  {
    id: "designs",
    label: "Designs",
    portals: ["architect"],
    icon: TextAlignStart,
    shows: opens("architect", "designs.read"),
    Page: DesignsPage,
  },
  {
    id: "decisions",
    label: "Decisions",
    portals: ["architect"],
    icon: ShieldCheck,
    shows: can("decisions.read"),
    Page: DecisionsPage,
  },
  {
    id: "standards",
    label: "Standards",
    portals: ["requester", "architect"],
    icon: BookOpen,
    shows: can("rules.read"),
    Page: StandardsPage,
  },
  {
    id: "agents",
    label: "Agents",
    portals: ["admin"],
    icon: UsersRound,
    shows: opens("admin"),
    Page: AgentsPage,
  },
  {
    id: "testing",
    label: "Go-live testing",
    portals: ["architect"],
    icon: FlaskConical,
    shows: (me) => opens("architect", "testing.read")(me) && me.features.includes("assurance-team"),
    Page: TestingPage,
  },
];

/** Pages opened from the top right, not the menu. */
export const SETTINGS: Page = {
  id: "settings",
  label: "Settings",
  portals: ["architect", "admin"],
  shows: (me) => sectionsFor(me).length > 0,
  Page: SettingsPage,
};
const PASSKEYS: Page = {
  id: "passkeys",
  label: "Your passkeys",
  portals: ["requester", "architect", "admin"],
  // Someone with a work login has none.
  shows: (me) => !me.workLogin,
  Page: PasskeysPage,
};

/** The page at an address, if this person can open it. */
export const pageFor = (id: string, me: Me): Page | undefined =>
  [...MENU, SETTINGS, PASSKEYS].find((page) => page.id === id && page.shows(me));

import {
  BookOpen,
  FlaskConical,
  House,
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
import { PasskeysPage } from "./pages/PasskeysPage";
import { SettingsPage } from "./pages/SettingsPage";
import { StandardsPage } from "./pages/StandardsPage";
import { sectionsFor } from "./pages/settings/sections";
import { TestingPage } from "./pages/TestingPage";
import type { TeamId } from "./teams";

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
  /** Only in this team's menu. Without it, the page is in every team's. */
  team?: TeamId;
  Page: ComponentType<PageProps>;
}

const everyone = () => true;
const can = (action: string) => (me: Me) => me.can.includes(action);

export const MENU: readonly (Page & { icon: LucideIcon })[] = [
  {
    id: "home",
    label: "Home",
    team: "architecture",
    icon: House,
    shows: everyone,
    Page: HomePage,
  },
  {
    id: "designs",
    label: "Designs",
    team: "architecture",
    icon: TextAlignStart,
    shows: can("designs.read"),
    Page: DesignsPage,
  },
  {
    id: "decisions",
    label: "Decisions",
    icon: ShieldCheck,
    shows: can("decisions.read"),
    Page: DecisionsPage,
  },
  {
    id: "standards",
    label: "Standards",
    icon: BookOpen,
    shows: can("rules.read"),
    Page: StandardsPage,
  },
  {
    id: "agents",
    label: "Agents",
    icon: UsersRound,
    shows: can("agents.read"),
    Page: AgentsPage,
  },
  // The two add-on teams bring their own page. Portfolio joins once it has one.
  {
    id: "testing",
    label: "Go-live testing",
    team: "assurance",
    icon: FlaskConical,
    shows: (me) => can("testing.read")(me) && me.features.includes("assurance-team"),
    Page: TestingPage,
  },
];

/** Pages opened from the top right, not the menu. */
export const SETTINGS: Page = {
  id: "settings",
  label: "Settings",
  shows: (me) => sectionsFor(me).length > 0,
  Page: SettingsPage,
};
const PASSKEYS: Page = {
  id: "passkeys",
  label: "Your passkeys",
  // Someone with a work login has none.
  shows: (me) => !me.workLogin,
  Page: PasskeysPage,
};

/** The page at an address, if this person can open it. */
export const pageFor = (id: string, me: Me): Page | undefined =>
  [...MENU, SETTINGS, PASSKEYS].find((page) => page.id === id && page.shows(me));

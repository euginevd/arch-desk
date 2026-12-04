import {
  Bot,
  Boxes,
  Building,
  House,
  PenLine,
  Play,
  Settings,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useState } from "react";

// The architect desk's pages: #/<page>.
export interface DeskPage {
  id: string;
  label: string;
  group: "Work" | "Desk";
  icon: LucideIcon;
  /** What the page will hold, shown until it's built. */
  about: string;
}

export const DESK_PAGES: readonly DeskPage[] = [
  {
    id: "home",
    label: "Home",
    group: "Work",
    icon: House,
    about:
      "What needs you now: runs waiting for sign-off across every customer, and anything overdue.",
  },
  {
    id: "customers",
    label: "Customers",
    group: "Work",
    icon: Building,
    about: "Every customer and the modules each one has switched on.",
  },
  {
    id: "systems",
    label: "Systems",
    group: "Work",
    icon: Boxes,
    about: "Each AI system under review, its repository and its test endpoint.",
  },
  {
    id: "runs",
    label: "Runs",
    group: "Work",
    icon: Play,
    about: "Every review run: which agents ran, what they found and the trace behind it.",
  },
  {
    id: "sign-off",
    label: "Sign-off",
    group: "Work",
    icon: PenLine,
    about: "The agents' drafts waiting for your go-live decision: go, go with conditions or no-go.",
  },
  {
    id: "agents",
    label: "Agents",
    group: "Desk",
    icon: Bot,
    about: "The review agents, their versions and how each one scores on its evaluation set.",
  },
  {
    id: "settings",
    label: "Settings",
    group: "Desk",
    icon: Settings,
    about: "Organisations, people and the desk's own settings.",
  },
];

export const deskHref = (page: string): string => `#/${page}`;

export function parseDeskPage(hash: string): string {
  return hash.replace(/^#\/?/, "").split("/")[0] || "home";
}

export function useDeskPage(): string {
  const [page, setPage] = useState(() => parseDeskPage(window.location.hash));
  useEffect(() => {
    const onChange = () => {
      setPage(parseDeskPage(window.location.hash));
    };
    window.addEventListener("hashchange", onChange);
    return () => {
      window.removeEventListener("hashchange", onChange);
    };
  }, []);
  return page;
}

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
    id: "reviews",
    label: "Reviews",
    group: "Work",
    icon: Play,
    about: "Every review: which agents ran, what they found and the trace behind it.",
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

/** The second part of #/<page>/<id>, if any. */
export function parseDeskId(hash: string): string | null {
  return hash.replace(/^#\/?/, "").split("/")[1] || null;
}

export function useDeskPage(): string {
  return useDeskRoute().page;
}

export function useDeskRoute(): { page: string; id: string | null } {
  const read = () => ({
    page: parseDeskPage(window.location.hash),
    id: parseDeskId(window.location.hash),
  });
  const [page, setPage] = useState(read);
  useEffect(() => {
    const onChange = () => {
      setPage(read());
    };
    window.addEventListener("hashchange", onChange);
    return () => {
      window.removeEventListener("hashchange", onChange);
    };
  }, []);
  return page;
}

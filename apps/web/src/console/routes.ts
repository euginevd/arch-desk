import { useEffect, useState } from "react";

// The customer console's pages. Each is core, or switched on per organisation by a feature
// flag; some are for the organisation's admins only. The API checks the same things.
export type PageId =
  | "home"
  | "reviews"
  | "actions"
  | "evidence"
  | "essential-eight"
  | "reports"
  | "risk"
  | "trust"
  | "integrations"
  | "people";

export interface PageDef {
  id: PageId;
  label: string;
  group: "Work" | "Assurance" | "Organisation";
  /** The feature flag that switches this page on; none means every organisation has it. */
  feature?: string;
  adminOnly?: boolean;
  /** What the page will hold, shown until it's built. */
  about: string;
}

export const PAGES: readonly PageDef[] = [
  {
    id: "home",
    label: "Home",
    group: "Work",
    about:
      "What needs you now: reviews waiting on you, actions due soon and decisions just signed.",
  },
  {
    id: "reviews",
    label: "AI security reviews",
    group: "Work",
    feature: "ai-security-review",
    about:
      "Each review of an AI system: scope, threat model, tests, fixes, retests and the architect's go-live decision.",
  },
  {
    id: "actions",
    label: "Actions",
    group: "Work",
    about: "Fixes and conditions from your reviews, each with an owner and a due date.",
  },
  {
    id: "evidence",
    label: "Evidence",
    group: "Work",
    about: "The evidence behind each decision: traces, test results and signed evidence packs.",
  },
  {
    id: "essential-eight",
    label: "Essential Eight",
    group: "Assurance",
    feature: "essential-eight",
    about: "Each strategy at its current and target maturity level, with the checks behind it.",
  },
  {
    id: "reports",
    label: "Reports",
    group: "Assurance",
    about: "Progress over time, upcoming sign-offs and who owns what.",
  },
  {
    id: "risk",
    label: "Risk register",
    group: "Assurance",
    about: "Accepted risks and exceptions, each with an owner and an expiry date.",
  },
  {
    id: "trust",
    label: "Trust page",
    group: "Assurance",
    feature: "trust-page",
    adminOnly: true,
    about: "Choose what your public trust page shows. Nothing is published until you say so.",
  },
  {
    id: "integrations",
    label: "Integrations",
    group: "Organisation",
    about: "Connect your repositories, cloud accounts and AI endpoints for the review agents.",
  },
  {
    id: "people",
    label: "People",
    group: "Organisation",
    adminOnly: true,
    about: "Who can open your organisation's console, and their role.",
  },
];

export const GROUPS = ["Work", "Assurance", "Organisation"] as const;

/** The pages this person can see in this organisation. */
export function visiblePages(features: readonly string[], admin: boolean): PageDef[] {
  return PAGES.filter(
    (page) => (!page.feature || features.includes(page.feature)) && (!page.adminOnly || admin),
  );
}

export interface Route {
  org: string | null;
  page: string;
  /** #/<org>/<page>/<id>: one item on the page, such as a review. */
  id?: string;
}

/** #/<org>/<page>/<id>, each optional. */
export function parseRoute(hash: string): Route {
  const [org = "", page = "", id = ""] = hash.replace(/^#\/?/, "").split("/");
  return { org: org || null, page: page || "home", ...(id ? { id } : {}) };
}

export function href(org: string, page: PageId = "home"): string {
  return `#/${encodeURIComponent(org)}/${page}`;
}

export function useHashRoute(): Route {
  const [route, setRoute] = useState(() => parseRoute(window.location.hash));
  useEffect(() => {
    const onChange = () => {
      setRoute(parseRoute(window.location.hash));
    };
    window.addEventListener("hashchange", onChange);
    return () => {
      window.removeEventListener("hashchange", onChange);
    };
  }, []);
  return route;
}

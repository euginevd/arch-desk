import { useSyncExternalStore } from "react";
import { portalOn, PORTALS } from "./portals";

// The portal is the path and its page is after the #: /reviewer#/designs/<id>. The server only sees
// the path. A portal's first page is the path alone: /reviewer.

export interface Route {
  /** The first part: which page. */
  page: string;
  /** What's after it: one design, or a section of Settings. */
  path: readonly string[];
}

/** What used to be in Settings, for an old link. */
const MOVED: Partial<Record<string, readonly [page: string, ...path: string[]]>> = {
  audit: ["audit"],
  rules: ["connections"],
  teams: ["settings", "features"],
  demo: ["settings", "features"],
  emails: ["settings", "workspace"],
};

export function parseRoute(hash: string, pathname = ""): Route {
  const [page = "", ...path] = hash
    .replace(/^#?\/*/, "")
    .split("/")
    .filter(Boolean);
  // Go-live's address before its reviews started from a design.
  if (page === "testing") return { page: "go-live", path: path[0] === "reviews" ? path : [] };
  const moved = page === "settings" ? MOVED[path[0] ?? ""] : undefined;
  // Model choice is on the page with the evaluations it comes from.
  if (page === "agents" && path[0] === "models") return { page, path: ["scores"] };
  if (page === "standards" && path[0] === "connection") return { page: "connections", path: [] };
  // The templates are in the library, for everyone.
  if (page === "templates") return { page: "library", path: [] };
  if (moved) return { page: moved[0], path: moved.slice(1) };
  const portal = portalOn(pathname);
  return { page: page || (portal ? PORTALS[portal].page : "home"), path };
}

/** The address of a page, for a link. Its portal comes in front once it's open (Workspace). */
export const href = (...parts: string[]): string =>
  `#/${parts.map((part) => encodeURIComponent(part)).join("/")}`;

export function go(...parts: string[]): void {
  window.location.hash = href(...parts);
}

const listen = (changed: () => void) => {
  window.addEventListener("hashchange", changed);
  return () => {
    window.removeEventListener("hashchange", changed);
  };
};
export function useRoute(): Route {
  const pathname = useSyncExternalStore(listen, () => window.location.pathname);
  return parseRoute(
    useSyncExternalStore(listen, () => window.location.hash),
    pathname,
  );
}

import { useSyncExternalStore } from "react";

// Every page's address is after the #: #/designs/<id>. The server only ever sees "/".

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
};

export function parseRoute(hash: string): Route {
  const [page = "", ...path] = hash
    .replace(/^#?\/*/, "")
    .split("/")
    .filter(Boolean);
  // Go-live's address before its reviews started from a design.
  if (page === "testing") return { page: "go-live", path: path[0] === "reviews" ? path : [] };
  const moved = page === "settings" ? MOVED[path[0] ?? ""] : undefined;
  if (page === "standards" && path[0] === "connection") return { page: "connections", path: [] };
  if (moved) return { page: moved[0], path: moved.slice(1) };
  return { page: page || "home", path };
}

/** The address of a page, for a link. */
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
export const useRoute = (): Route =>
  parseRoute(useSyncExternalStore(listen, () => window.location.hash));

/**
 * There used to be a side for customers at /app and one for the architect at /desk. An old
 * bookmark opens Home. A one-time link still works.
 */
export function leaveOldAddress(): void {
  const { pathname, hash } = window.location;
  if (!/^\/(app|desk)(\/|$)/.test(pathname)) return;
  window.history.replaceState(null, "", `/${hash.startsWith("#/enrol/") ? hash : ""}`);
}

import { useSyncExternalStore } from "react";

// Every page's address is after the #: #/designs/<id>. The server only ever sees
// "/app/".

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
  // The templates are in the library, for everyone.
  if (page === "templates") return { page: "library", path: [] };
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

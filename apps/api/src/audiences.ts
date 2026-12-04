import type { Config } from "./config.js";

// Two audiences share one API. Each has its own route prefix, cookie, signing key and roles,
// so a session for one is never accepted by the other.
export type Role = "architect" | "customer_admin" | "customer_member";

export interface Audience {
  id: "app" | "desk";
  /** Routes live under /api/<id>/ and the cookie is only sent there. */
  prefix: string;
  cookie: string;
  /** Roles allowed through this audience's gate. */
  roles: readonly Role[];
  /** How long a session lasts, in seconds. */
  ttl: number;
  key: (config: Config) => string;
}

export const APP: Audience = {
  id: "app",
  prefix: "/api/app",
  cookie: "av_app_session",
  roles: ["customer_admin", "customer_member"],
  ttl: 12 * 60 * 60,
  key: (config) => config.SESSION_KEY_APP,
};

export const DESK: Audience = {
  id: "desk",
  prefix: "/api/desk",
  cookie: "av_desk_session",
  roles: ["architect"],
  ttl: 8 * 60 * 60,
  key: (config) => config.SESSION_KEY_DESK,
};

export const AUDIENCES = [APP, DESK] as const;

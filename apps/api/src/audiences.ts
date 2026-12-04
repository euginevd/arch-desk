import type { Person } from "./accounts.js";
import type { Config } from "./config.js";

// Two audiences share one API. Each has its own route prefix, cookie, signing key and test of
// who may pass, so a session for one is never accepted by the other.
export interface Audience {
  id: "app" | "desk";
  /** Routes live under /api/<id>/ and the cookie is only sent there. */
  prefix: string;
  cookie: string;
  /** Who this audience's gate lets through. */
  admits: (person: Person) => boolean;
  /** How long a session lasts, in seconds. */
  ttl: number;
  key: (config: Config) => string;
}

export const APP: Audience = {
  id: "app",
  prefix: "/api/app",
  cookie: "av_app_session",
  admits: (person) => person.memberships.length > 0,
  ttl: 12 * 60 * 60,
  key: (config) => config.SESSION_KEY_APP,
};

export const DESK: Audience = {
  id: "desk",
  prefix: "/api/desk",
  cookie: "av_desk_session",
  admits: (person) => person.architect,
  ttl: 8 * 60 * 60,
  key: (config) => config.SESSION_KEY_DESK,
};

export const AUDIENCES = [APP, DESK] as const;

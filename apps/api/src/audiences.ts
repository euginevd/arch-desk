import type { Person } from "./accounts.ts";
import type { Config } from "./config.ts";

// Two audiences share one API. Each has its own route prefix, cookie, signing key and test of
// who may pass, so a session for one is never accepted by the other.
export interface Audience {
  id: "app" | "desk" | "work";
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

/**
 * The one app every role signs in to (#82). It takes over from the two sides above in ARC-23. A
 * session names its audience, so the desk's key can sign both and neither accepts the other's.
 */
export const WORK: Audience = {
  id: "work",
  prefix: "/api/work",
  cookie: "ad_session",
  admits: () => false,
  ttl: 8 * 60 * 60,
  key: (config) => config.SESSION_KEY_DESK,
};

export const AUDIENCES = [APP, DESK] as const;

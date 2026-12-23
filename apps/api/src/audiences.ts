import type { Config } from "./config.ts";

/** The one session, for every role: where its routes are, its cookie, its key and how long it lasts. */
export interface Audience {
  /** Named in the signed session, so a token made for anything else is refused. */
  id: "work";
  /** Routes live under here, and the cookie is only sent there. */
  prefix: string;
  cookie: string;
  /** How long a session lasts, in seconds. */
  ttl: number;
  key: (config: Config) => string;
}

export const WORK: Audience = {
  id: "work",
  prefix: "/api/work",
  cookie: "ad_session",
  ttl: 8 * 60 * 60,
  key: (config) => config.SESSION_KEY,
};

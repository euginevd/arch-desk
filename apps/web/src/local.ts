/** The All portals page. It's at the top of this site, unless it's hosted by itself somewhere else. */
export const PROJECT_URL = import.meta.env.VITE_PROJECT_URL || "/";
/**
 * Before it's known whose portal it is: a one-time link, or back from a work login. Someone who's
 * signed in goes on to their own portal. The server has it too (apps/api/src/pages.ts).
 */
export const SIGN_IN = "/sign-in";

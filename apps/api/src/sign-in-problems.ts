/** What went wrong, by a short name. The web app has the words for each (work-login.ts there). */
export const SIGN_IN_PROBLEMS = [
  "start-again",
  "cancelled",
  "provider-down",
  "setup",
  "not-accepted",
  "no-role",
  "email-taken",
  "link-used",
  "already-linked",
  "last-administrator",
  "someone-else",
  "not-recent",
  "no-mfa",
  "not-strong",
] as const;
export type SignInProblem = (typeof SIGN_IN_PROBLEMS)[number];

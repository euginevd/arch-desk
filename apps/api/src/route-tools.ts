import { z } from "zod";
import type { DesignRefused } from "./designs.ts";
import type { Worker } from "./roles.ts";
import type { WorkContext } from "./work-routes.ts";

// Small things every work route uses: reading what was sent, and saying no in plain words.

/** Signing needs a sign-in from the last ten minutes. */
export const SIGN_FRESH_SECONDS = 10 * 60;

export const Words = (max: number) => z.string().trim().min(1).max(max);

/** The body isn't right, in words for the person. */
export class BadBody extends Error {}
export const check = <T>(schema: z.ZodType<T>, value: unknown): T => {
  const parsed = schema.safeParse(value);
  if (parsed.success) return parsed.data;
  const issue = parsed.error.issues[0];
  throw new BadBody(`${issue?.path.join(".") || "The request"}: ${issue?.message ?? "not right"}`);
};
export const json = async (c: WorkContext) => (await c.req.json().catch(() => null)) as unknown;
export const param = (c: WorkContext, name: string) => c.req.param(name) ?? "";

export const fresh = (c: WorkContext) =>
  Math.floor(Date.now() / 1000) - c.get("signedInAt") <= SIGN_FRESH_SECONDS;
export const stale = (c: WorkContext) =>
  c.json({ error: "Sign in again to do this.", reason: "sign-in-again" }, 403);

/** Whose designs this person may open: every team's for a named architect, else only their own. */
export const teamsSeen = (worker: Worker): string[] | undefined =>
  worker.roles.includes("named_architect") ? undefined : worker.teams.map((team) => team.id);

/** The status that goes with a refusal. */
export function refusalStatus(reason: DesignRefused["reason"]): 403 | 404 | 409 | 429 | 503 {
  switch (reason) {
    case "missing":
      return 404;
    case "own-design":
      return 403;
    case "too-many":
      return 429;
    case "no-engine":
      return 503;
    default:
      return 409;
  }
}

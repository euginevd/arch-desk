import type { Context } from "hono";
import type { z } from "zod";
import type { Action, Worker } from "./roles.ts";

// What every file of work routes shares: the signed-in person, the shape of a route, and the
// checks that come up again and again.

export interface WorkEnv {
  /** signedInAt: when this session began, in Unix seconds. Signing needs a recent one. */
  Variables: { worker: Worker; signedInAt: number };
}
export type WorkContext = Context<WorkEnv>;
export type Method = "GET" | "POST" | "PUT" | "DELETE";
export type On = (
  method: Method,
  path: string,
  action: Action,
  work: (c: WorkContext) => Response | Promise<Response>,
) => void;

/** Signing, and changing who can sign in, need a sign-in from the last ten minutes. */
export const SIGN_FRESH_SECONDS = 10 * 60;

export const fresh = (c: WorkContext) =>
  Math.floor(Date.now() / 1000) - c.get("signedInAt") <= SIGN_FRESH_SECONDS;
/** The web app asks for a new sign-in when it sees this reason, then tries again. */
export const stale = (c: WorkContext) =>
  c.json({ error: "Sign in again to do this.", reason: "sign-in-again" }, 403);

/** The body isn't right, in words for the person. */
export class BadBody extends Error {}
export const check = <T>(schema: z.ZodType<T>, value: unknown): T => {
  const parsed = schema.safeParse(value);
  if (parsed.success) return parsed.data;
  const issue = parsed.error.issues[0];
  throw new BadBody(`${issue?.path.join(".") || "The request"}: ${issue?.message ?? "not right"}`);
};
export const json = async (c: WorkContext) => (await c.req.json().catch(() => null)) as unknown;

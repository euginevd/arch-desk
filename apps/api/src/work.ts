import type { Context } from "hono";
import { z } from "zod";
import type { RecordStatus } from "@arch-desk/schemas";
import type { DesignRefused, Designs } from "./designs.ts";
import type { Action, Worker } from "./roles.ts";

// What every file of work routes shares: the signed-in person, the shape of a route, and the
// checks that come up again and again.

export interface WorkEnv {
  /** signedInAt: when they last proved who they are, in Unix seconds. Signing needs a recent one. */
  Variables: {
    worker: Worker;
    signedInAt: number;
    /** The design a request just made, for the log. Its address can't name it yet. */
    madeDesign?: string;
  };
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

/** Whose designs this person may open: every team's for a named architect, else only their own. */
export const teamsSeen = (worker: Worker): string[] | undefined =>
  worker.roles.includes("named_architect") ? undefined : worker.teams.map((team) => team.id);

/**
 * Whether the person can open this design: any design for a named architect, and only their own
 * teams' for a project team. Anyone else gets the same answer as for one that isn't there.
 */
export async function opensDesign(
  store: Designs,
  worker: Worker,
  designId: string,
): Promise<boolean> {
  const team = await store.teamOf(worker.orgId, designId);
  if (team === null) return false;
  return worker.roles.includes("named_architect") || worker.teams.some((own) => own.id === team);
}

export const SIGNED: readonly RecordStatus[] = ["signed", "superseded"];
/** The decisions this person may read, or undefined for all. Drafts are the architect's. */
export const decisionsSeen = (worker: Worker): readonly RecordStatus[] | undefined =>
  worker.roles.includes("named_architect") ? undefined : SIGNED;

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

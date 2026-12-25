/*
 * The one place that talks to the server. Each area of the app has its own file beside this one:
 * it checks every answer against a schema, and the types come from the schemas.
 */
import { z } from "zod";

const PREFIX = "/api/work";

const ErrorSchema = z.object({
  error: z.string(),
  reason: z.string().optional(),
  installUrl: z.string().optional(),
  problems: z.array(z.string()).optional(),
  token: z.string().optional(),
});

interface Details {
  /** The server's own short name for what's wrong, such as "last-administrator". */
  reason?: string | undefined;
  /** Where to install the GitHub App, when that's what's missing. */
  installUrl?: string | undefined;
  /** What's wrong with something long, line by line. */
  problems?: string[] | undefined;
  /** A one-time link's token, to move from a passkey to a work login. */
  token?: string | undefined;
}

export class ApiError extends Error {
  readonly reason: string | undefined;
  readonly installUrl: string | undefined;
  readonly problems: string[];
  readonly token: string | undefined;
  constructor(
    readonly status: number,
    message: string,
    { reason, installUrl, problems = [], token }: Details = {},
  ) {
    super(message);
    this.name = "ApiError";
    this.reason = reason;
    this.installUrl = installUrl;
    this.problems = problems;
    this.token = token;
  }
}

/** What went wrong, in words a page can show. */
export const problem = (caught: unknown): string =>
  caught instanceof ApiError ? caught.message : "Something went wrong.";

interface Init {
  method?: "GET" | "POST" | "PUT" | "DELETE";
  /** Sent as JSON. */
  json?: unknown;
  /** Sent as it is: a file, or a form with files in it. */
  body?: Blob | FormData;
  /** For something polled. The answer is UNCHANGED while the server's ETag stays the same. */
  seen?: Seen;
}
/** The ETag of what the page already has. A new answer puts its own in here. */
export interface Seen {
  tag: string | null;
}
export const UNCHANGED = Symbol("unchanged");
/** `path` starts after /api/work. The answer still has to be checked. */
export type Call = (path: string, init?: Init) => Promise<unknown>;

/** A path from its parts, each made safe. */
export const at = (base: string, ...parts: string[]): string =>
  [base, ...parts.map(encodeURIComponent)].join("/");

/** One request. The sign-in calls use this. Everything else goes through `createCall`. */
export const request: Call = async (path, { method = "GET", json, body, seen } = {}) => {
  let response: Response;
  try {
    response = await fetch(`${PREFIX}${path}`, {
      method,
      credentials: "same-origin",
      headers: {
        Accept: "application/json",
        ...(json === undefined ? {} : { "Content-Type": "application/json" }),
        ...(seen?.tag ? { "If-None-Match": seen.tag } : {}),
      },
      body: json === undefined ? (body ?? null) : JSON.stringify(json),
    });
  } catch {
    throw new ApiError(0, "We couldn't reach the server.");
  }
  if (response.status === 204) return null;
  if (seen && response.status === 304) return UNCHANGED;
  const answer: unknown = await response.json().catch(() => null);
  if (response.ok) {
    if (seen) seen.tag = response.headers.get("ETag");
    return answer;
  }
  const { data } = ErrorSchema.safeParse(answer);
  throw new ApiError(response.status, data?.error ?? "Something went wrong.", {
    reason: data?.reason,
    installUrl: data?.installUrl?.startsWith("https://github.com/") ? data.installUrl : undefined,
    problems: data?.problems,
    token: data?.token,
  });
};

export interface Hooks {
  /** The session has ended, so the sign-in page comes back. */
  onSignedOut?: () => void;
  /** The server wants a recent sign-in. Answers whether the same person signed in again. */
  signInAgain?: () => Promise<boolean>;
}

/**
 * Every call after sign-in. An ended session brings back the sign-in page. A change that needs a
 * recent sign-in asks for one, then runs once more, so no page has to handle either.
 */
export function createCall({ onSignedOut, signInAgain }: Hooks = {}): Call {
  return async (path, init) => {
    try {
      return await request(path, init);
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      if (error.status === 401) onSignedOut?.();
      if (error.reason === "sign-in-again" && (await signInAgain?.())) return request(path, init);
      throw error;
    }
  };
}

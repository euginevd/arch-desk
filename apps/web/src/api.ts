/*
 * The one module that talks to the API. Each side (the customer console and the architect desk)
 * has its own prefix and its own session cookie. Every response is checked against a schema
 * here, at the boundary; the types come from the schemas.
 */
import { z } from "zod";

export type Side = "app" | "desk";

export const RoleSchema = z.enum(["architect", "customer_admin", "customer_member"]);
export type Role = z.infer<typeof RoleSchema>;

export const MeSchema = z.object({
  name: z.string(),
  email: z.string(),
  role: RoleSchema,
  org: z.object({ id: z.string(), name: z.string() }).nullable(),
});
export type Me = z.infer<typeof MeSchema>;

export const TestAccountSchema = z.object({
  key: z.string(),
  label: z.string(),
  name: z.string(),
  org: z.string().nullable(),
});
export type TestAccount = z.infer<typeof TestAccountSchema>;

const ErrorSchema = z.object({ error: z.string() });

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export const isUnauthorised = (error: unknown): boolean =>
  error instanceof ApiError && error.status === 401;

interface Request {
  method?: "GET" | "POST";
  body?: string;
  headers?: Record<string, string>;
}

async function call(path: string, init: Request = {}): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(path, {
      method: init.method ?? "GET",
      body: init.body,
      credentials: "same-origin",
      headers: { Accept: "application/json", ...init.headers },
    });
  } catch {
    throw new ApiError(0, "We couldn't reach the server.");
  }
  if (response.status === 204) return null;
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const parsed = ErrorSchema.safeParse(body);
    throw new ApiError(
      response.status,
      parsed.success ? parsed.data.error : "Something went wrong.",
    );
  }
  return body;
}

export function createApi(side: Side) {
  const prefix = `/api/${side}`;
  const post = (path: string, body?: unknown) =>
    call(`${prefix}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

  return {
    side,
    async me(): Promise<Me> {
      return MeSchema.parse(await call(`${prefix}/me`));
    },
    async testAccounts(): Promise<TestAccount[]> {
      return z.array(TestAccountSchema).parse(await call(`${prefix}/test-accounts`));
    },
    async testSignIn(account: string): Promise<Me> {
      return MeSchema.parse(await post("/test-sign-in", { account }));
    },
    async signOut(): Promise<void> {
      await post("/sign-out");
    },
  };
}

export type Api = ReturnType<typeof createApi>;

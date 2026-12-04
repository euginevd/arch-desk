/*
 * The one module that talks to the API. Each side (the customer console and the architect desk)
 * has its own prefix and its own session cookie. Every response is checked against a schema
 * here, at the boundary; the types come from the schemas.
 */
import { z } from "zod";

export type Side = "app" | "desk";

export const OrgRoleSchema = z.enum(["customer_admin", "customer_member"]);
export type OrgRole = z.infer<typeof OrgRoleSchema>;

const OrgRefSchema = z.object({ id: z.string(), name: z.string() });

export const MeSchema = z.object({
  name: z.string(),
  email: z.string(),
  architect: z.boolean(),
  memberships: z.array(z.object({ org: OrgRefSchema, role: OrgRoleSchema })),
});
export type Me = z.infer<typeof MeSchema>;

// Features the API doesn't know yet are dropped, not fatal: the nav just doesn't show them.
export const OrgSchema = z.object({
  org: OrgRefSchema,
  role: OrgRoleSchema,
  features: z.array(z.string()),
});
export type Org = z.infer<typeof OrgSchema>;

export const TestAccountSchema = z.object({
  key: z.string(),
  label: z.string(),
  name: z.string(),
  org: z.string().nullable(),
});
export type TestAccount = z.infer<typeof TestAccountSchema>;

export const CustomersSchema = z.object({
  features: z.array(z.string()),
  customers: z.array(z.object({ id: z.string(), name: z.string(), features: z.array(z.string()) })),
});
export type Customers = z.infer<typeof CustomersSchema>;

export const ModuleSchema = z.object({
  id: z.string(),
  name: z.string(),
  kind: z.enum(["module", "feature"]),
  package: z.object({ id: z.string(), name: z.string() }).nullable(),
  siteModules: z.array(z.object({ id: z.string(), name: z.string() })),
});
export type DeskModule = z.infer<typeof ModuleSchema>;

export const FlagChangeSchema = z.object({
  at: z.string(),
  by: z.string(),
  orgId: z.string(),
  feature: z.string(),
  on: z.boolean(),
  reason: z.string(),
});
export type FlagChange = z.infer<typeof FlagChangeSchema>;

const ChangeLineSchema = z.object({ version: z.string(), date: z.string(), note: z.string() });

export const MethodSchema = z.object({
  version: z.string(),
  changelog: z.array(ChangeLineSchema),
  tests: z.object({ version: z.string(), count: z.number() }),
  cards: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      version: z.string(),
      changelog: z.array(ChangeLineSchema),
      job: z.string(),
      steps: z.array(z.string()),
      teams: z.array(z.string()),
      tools: z.array(z.string()),
      output: z.string(),
      limits: z.object({ maxSteps: z.number(), maxOutputTokens: z.number() }),
      evals: z
        .object({
          model: z.string(),
          ranAt: z.string(),
          passed: z.number(),
          total: z.number(),
          cases: z.array(
            z.object({
              id: z.string(),
              title: z.string(),
              passed: z.boolean(),
              problems: z.array(z.string()),
            }),
          ),
        })
        .nullable(),
    }),
  ),
});
export type Method = z.infer<typeof MethodSchema>;
export type AgentCard = Method["cards"][number];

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
  method?: "GET" | "POST" | "PUT";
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
    async org(id: string): Promise<Org> {
      return OrgSchema.parse(await call(`${prefix}/orgs/${encodeURIComponent(id)}`));
    },
    async modules(): Promise<DeskModule[]> {
      return z.array(ModuleSchema).parse(await call(`${prefix}/modules`));
    },
    async customers(): Promise<Customers> {
      return CustomersSchema.parse(await call(`${prefix}/customers`));
    },
    async setFeature(
      org: string,
      feature: string,
      on: boolean,
      reason: string,
    ): Promise<FlagChange> {
      const path = `${prefix}/customers/${encodeURIComponent(org)}/features/${encodeURIComponent(feature)}`;
      return FlagChangeSchema.parse(
        await call(path, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ on, reason }),
        }),
      );
    },
    async method(): Promise<Method> {
      return MethodSchema.parse(await call(`${prefix}/method`));
    },
    async changes(): Promise<FlagChange[]> {
      return z.array(FlagChangeSchema).parse(await call(`${prefix}/changes`));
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

import { z } from "zod";
import { REPO_REF } from "./github.ts";
import { connectRules, type RulesDeps, RulesRefused, syncRules } from "./rules.ts";
import { RepoNameSchema } from "./system-routes.ts";
import type { On, WorkContext } from "./work-routes.ts";

// The rules connection and its versions. Each route names what the person needs to be able to do.

const ConnectSchema = z.strictObject({
  repo: RepoNameSchema,
  branch: z.string().trim().default("main").pipe(z.string().regex(REPO_REF, "Give a branch.")),
});

/** A version's number in an address. Nine digits always fit the database's integer. */
const numberOf = (value: string | undefined) =>
  /^[1-9]\d{0,8}$/.test(value ?? "") ? Number(value) : null;

const STATUS = { "no-version": 404, "try-later": 503 } as const;

export function rulesRoutes(on: On, deps: RulesDeps) {
  const store = deps.rules;
  const org = (c: WorkContext) => c.get("worker").orgId;
  const actor = (c: WorkContext) => c.get("worker").id;

  /** Turns a refusal into an answer. */
  const answer =
    (work: (c: WorkContext) => Promise<Response>) =>
    async (c: WorkContext): Promise<Response> => {
      try {
        return await work(c);
      } catch (error) {
        if (!(error instanceof RulesRefused)) throw error;
        const status = error.reason in STATUS ? STATUS[error.reason as keyof typeof STATUS] : 409;
        const installUrl = error.reason === "no-access" ? deps.github?.installUrl : undefined;
        return c.json({ error: error.message, reason: error.reason, installUrl }, status);
      }
    };

  const noVersion = (c: WorkContext) => c.json({ error: "No such version." }, 404);

  // Where the rules come from, and every version without its rules.
  on(
    "GET",
    "/rules",
    "rules.versions",
    answer(async (c) =>
      c.json({
        connection: await store.connection(org(c)),
        versions: await store.versions(org(c)),
      }),
    ),
  );

  on(
    "PUT",
    "/rules/connection",
    "rules.connect",
    answer(async (c) => {
      const body = ConnectSchema.safeParse(await c.req.json().catch(() => null));
      if (!body.success) {
        return c.json({ error: body.error.issues[0]?.message ?? "Give owner/name." }, 400);
      }
      await connectRules(deps, { orgId: org(c), ...body.data, byId: actor(c) });
      return c.json(await store.connection(org(c)));
    }),
  );

  on(
    "POST",
    "/rules/sync",
    "rules.sync",
    answer(async (c) => {
      const { number, isNew } = await syncRules(deps, { orgId: org(c), byId: actor(c) });
      return c.json({ isNew, version: await store.version(org(c), number) }, isNew ? 201 : 200);
    }),
  );

  // The rules reviews use now.
  on(
    "GET",
    "/rules/published",
    "rules.read",
    answer(async (c) => {
      const inUse = await store.inUse(org(c));
      return inUse ? c.json(inUse) : c.json({ error: "No rules are published yet." }, 404);
    }),
  );

  on(
    "GET",
    "/rules/versions/:number",
    "rules.versions",
    answer(async (c) => {
      const number = numberOf(c.req.param("number"));
      const version = number && (await store.version(org(c), number));
      return version ? c.json(version) : noVersion(c);
    }),
  );

  // What's different in this version, compared with ?from=.
  on(
    "GET",
    "/rules/versions/:number/diff",
    "rules.versions",
    answer(async (c) => {
      const to = numberOf(c.req.param("number"));
      const from = numberOf(c.req.query("from"));
      if (!from) return c.json({ error: "Say which version to compare with, as ?from=1." }, 400);
      const diff = to && (await store.diff(org(c), from, to));
      return diff ? c.json(diff) : noVersion(c);
    }),
  );

  on(
    "POST",
    "/rules/versions/:number/publish",
    "rules.publish",
    answer(async (c) => {
      const number = numberOf(c.req.param("number"));
      if (!number) return noVersion(c);
      await store.publish(org(c), number, actor(c));
      return c.json(await store.version(org(c), number));
    }),
  );
}

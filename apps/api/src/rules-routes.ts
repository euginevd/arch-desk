import type { Context, Env, Hono } from "hono";
import { z } from "zod";
import type { Db } from "./db.ts";
import { type GitHub, type PublicGitHub, REPO_REF } from "./github.ts";
import type { Repo } from "./repo.ts";
import { connectRules, rules, RulesRefused, syncRules } from "./rules.ts";
import { RepoNameSchema } from "./system-routes.ts";

// The rules connection and its versions, for one organisation. The caller mounts these behind its
// own sign-in gate, and says who's acting. Roles for each action come with ARC-12.

const ConnectSchema = z.strictObject({
  repo: RepoNameSchema,
  branch: z.string().trim().default("main").pipe(z.string().regex(REPO_REF, "Give a branch.")),
});

/** A version's number in an address. Nine digits always fit the database's integer. */
const numberOf = (value: string | undefined) =>
  /^[1-9]\d{0,8}$/.test(value ?? "") ? Number(value) : null;

const STATUS = { "no-version": 404, "try-later": 503 } as const;

export function rulesRoutes<E extends Env>(opts: {
  routes: Hono<E>;
  db: Db;
  data: Pick<Repo, "org">;
  github: GitHub | null;
  publicGitHub: PublicGitHub;
  /** The id of the person making the request. */
  actor: (c: Context<E>) => string;
}) {
  const { routes, data, github, actor } = opts;
  const store = rules(opts.db);
  const deps = { rules: store, github, publicGitHub: opts.publicGitHub };

  /** Finds the organisation, and turns a refusal into an answer. */
  const forOrg =
    (work: (c: Context<E>, orgId: string) => Promise<Response>) => async (c: Context<E>) => {
      const org = await data.org(c.req.param("org") ?? "");
      if (!org) return c.json({ error: "No such customer." }, 404);
      try {
        return await work(c, org.id);
      } catch (error) {
        if (!(error instanceof RulesRefused)) throw error;
        const status = error.reason in STATUS ? STATUS[error.reason as keyof typeof STATUS] : 409;
        const installUrl = error.reason === "no-access" ? github?.installUrl : undefined;
        return c.json({ error: error.message, reason: error.reason, installUrl }, status);
      }
    };

  const noVersion = (c: Context<E>) => c.json({ error: "No such version." }, 404);
  const at = "/customers/:org/rules";

  // Where the rules come from, and every version without its rules.
  routes.get(
    at,
    forOrg(async (c, org) =>
      c.json({ connection: await store.connection(org), versions: await store.versions(org) }),
    ),
  );

  routes.put(
    `${at}/connection`,
    forOrg(async (c, org) => {
      const body = ConnectSchema.safeParse(await c.req.json().catch(() => null));
      if (!body.success) {
        return c.json({ error: body.error.issues[0]?.message ?? "Give owner/name." }, 400);
      }
      await connectRules(deps, { orgId: org, ...body.data, byId: actor(c) });
      return c.json(await store.connection(org));
    }),
  );

  routes.post(
    `${at}/sync`,
    forOrg(async (c, org) => {
      const { number, isNew } = await syncRules(deps, { orgId: org, byId: actor(c) });
      return c.json({ isNew, version: await store.version(org, number) }, isNew ? 201 : 200);
    }),
  );

  // The rules reviews use now.
  routes.get(
    `${at}/published`,
    forOrg(async (c, org) => {
      const inUse = await store.inUse(org);
      return inUse ? c.json(inUse) : c.json({ error: "No rules are published yet." }, 404);
    }),
  );

  routes.get(
    `${at}/versions/:number`,
    forOrg(async (c, org) => {
      const number = numberOf(c.req.param("number"));
      const version = number && (await store.version(org, number));
      return version ? c.json(version) : noVersion(c);
    }),
  );

  // What's different in this version, compared with ?from=.
  routes.get(
    `${at}/versions/:number/diff`,
    forOrg(async (c, org) => {
      const to = numberOf(c.req.param("number"));
      const from = numberOf(c.req.query("from"));
      if (!from) return c.json({ error: "Say which version to compare with, as ?from=1." }, 400);
      const diff = to && (await store.diff(org, from, to));
      return diff ? c.json(diff) : noVersion(c);
    }),
  );

  routes.post(
    `${at}/versions/:number/publish`,
    forOrg(async (c, org) => {
      const number = numberOf(c.req.param("number"));
      if (!number) return noVersion(c);
      await store.publish(org, number, actor(c));
      return c.json(await store.version(org, number));
    }),
  );
}

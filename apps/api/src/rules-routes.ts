import { z } from "zod";
import type { Db } from "./db.ts";
import { gitHubWeb, REPO_REF } from "./github.ts";
import { GITHUB_ACCOUNT, GitHubRefused } from "./github-app.ts";
import {
  connectRules,
  reading,
  type RulesDeps,
  RulesRefused,
  syncRules,
  UPLOADED,
  uploadRules,
} from "./rules.ts";
import { type Sent, UploadRefused } from "./rules-upload.ts";
import { designs } from "./designs.ts";
import { can, reviews, type Worker } from "./roles.ts";
import { RepoNameSchema } from "./system-routes.ts";
import { ruleUse } from "./rule-use.ts";
import { check, decisionsSeen, json, type On, type WorkContext } from "./work.ts";

// The rules connection and its versions. Each route names what the person needs to be able to do.

const ConnectSchema = z.strictObject({
  repo: RepoNameSchema,
  branch: z.string().trim().default("main").pipe(z.string().regex(REPO_REF, "Give a branch.")),
});

const AccountSchema = z.strictObject({
  account: z.string().trim().regex(GITHUB_ACCOUNT, "Give the name of a GitHub account.").optional(),
});

const MadeSchema = z.strictObject({
  code: z.string().regex(/^[A-Za-z0-9_-]{1,200}$/),
  state: z.string().min(1).max(2000),
});

/** A version's number in an address. Nine digits always fit the database's integer. */
const numberOf = (value: string | undefined) =>
  /^[1-9]\d{0,8}$/.test(value ?? "") ? Number(value) : null;

const STATUS = { "no-version": 404, "try-later": 503 } as const;

export function rulesRoutes(
  on: On,
  deps: RulesDeps,
  /** Starts what was waiting for rules, once there are some. */
  onPublished: (orgId: string) => Promise<void>,
) {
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
        if (error instanceof UploadRefused) return c.json({ error: error.message }, 400);
        if (error instanceof GitHubRefused) return c.json({ error: error.message }, 409);
        if (!(error instanceof RulesRefused)) throw error;
        const status = error.reason in STATUS ? STATUS[error.reason as keyof typeof STATUS] : 409;
        return c.json({ error: error.message, reason: error.reason }, status);
      }
    };

  const noVersion = (c: WorkContext) => c.json({ error: "No such version." }, 404);

  // Where the rules come from, and every version without its rules. Both are empty before the
  // first connection.
  on(
    "GET",
    "/rules",
    "rules.versions",
    answer(async (c) =>
      c.json({
        connection: await store.connection(org(c)),
        versions: await store.versions(org(c)),
        inUse: (await store.inUse(org(c)))?.version.version ?? null,
        gitHubAccount: await store.gitHubAccount(org(c)),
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
    "DELETE",
    "/rules/connection",
    "rules.connect",
    answer(async (c) => {
      await store.disconnect(org(c), actor(c));
      return c.body(null, 204);
    }),
  );

  // What's left to do on GitHub before a repo can be connected, and the way back from there.
  on(
    "POST",
    "/rules/github",
    "rules.connect",
    answer(async (c) => {
      const { account } = check(AccountSchema, await json(c));
      const { connectGitHub } = deps;
      if (!connectGitHub) return c.json({ error: "Not found." }, 404);
      // Every change comes from one of the server's own addresses (app.ts), so GitHub returns there.
      const origin = c.req.header("Origin") ?? new URL(c.req.url).origin;
      const asked = { orgId: org(c), byId: actor(c), account, origin };
      return c.json(await reading({ repo: "GitHub", branch: "" }, () => connectGitHub.next(asked)));
    }),
  );

  on(
    "POST",
    "/rules/github/app",
    "rules.connect",
    answer(async (c) => {
      const { code, state } = check(MadeSchema, await json(c));
      if (!deps.connectGitHub) return c.json({ error: "Not found." }, 404);
      return c.json(await deps.connectGitHub.made({ orgId: org(c), byId: actor(c), code, state }));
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

  // Files, folders and zips. Each upload is the whole set, and loads as the next version.
  on(
    "POST",
    "/rules/upload",
    "rules.connect",
    answer(async (c) => {
      const form = await c.req.formData().catch(() => null);
      // Each file's folders come beside it: a file in a form has only a name.
      const paths = form?.getAll("path") ?? [];
      const files: Sent[] = [];
      for (const [i, file] of (form?.getAll("files") ?? []).entries()) {
        if (typeof file === "string") continue;
        const path = paths[i];
        files.push({
          path: (typeof path === "string" && path) || file.name,
          bytes: new Uint8Array(await file.arrayBuffer()),
        });
      }
      if (!files.length) return c.json({ error: "Pick at least one file." }, 400);
      const { number, isNew } = await uploadRules(deps, { orgId: org(c), byId: actor(c), files });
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

  // What this version would add, change and remove, with each rule's words, compared with what's
  // in use now. It works for the first version too.
  on(
    "GET",
    "/rules/versions/:number/changes",
    "rules.versions",
    answer(async (c) => {
      const number = numberOf(c.req.param("number"));
      const changes = number && (await store.changes(org(c), number));
      return changes ? c.json(changes) : noVersion(c);
    }),
  );

  on(
    "POST",
    "/rules/versions/:number/publish",
    "rules.versions",
    answer(async (c) => {
      const number = numberOf(c.req.param("number"));
      if (!number) return noVersion(c);
      // An admin turns on the first one, so setup needs nobody else. After that it's the architect's.
      if (!can(c.get("worker").roles, "rules.publish") && (await store.inUse(org(c)))) {
        return c.json({ error: "Only an architect can publish a new version." }, 403);
      }
      await store.publish(org(c), number, actor(c));
      await onPublished(org(c));
      return c.json(await store.version(org(c), number));
    }),
  );
}

/** The Rules page: the rules in use, and how reviews have gone against each one. */
export function standardsRoutes(on: On, db: Db, deps: RulesDeps) {
  const store = deps.rules;
  const use = ruleUse(db);
  const web = (path: string) => `${deps.webUrl ?? gitHubWeb()}/${path}`;
  /** An address in the repo, or null for standards that were uploaded. */
  const inRepo = (repo: string, path = "") => (repo === UPLOADED ? null : web(repo + path));
  const work = designs(db);
  /**
   * By rule, who has an exception to it and until when, the first to end first. Null for someone
   * who can't read exceptions. One that was closed isn't an exception any more.
   */
  const exceptionsFor = async ({ orgId, roles }: Worker) => {
    if (!can(roles, "exceptions.read")) return () => null;
    const live = (await work.exceptions(orgId))
      .filter((each) => each.state !== "closed")
      .sort((a, b) => a.endsOn.localeCompare(b.endsOn));
    return (rule: string) =>
      live
        .filter((each) => each.rule === rule)
        .map(({ id, designName, team, riskOwner, endsOn, state, daysLeft }) => ({
          ...{ id, designName, team, riskOwner, endsOn, state, daysLeft },
        }));
  };

  on("GET", "/standards", "rules.read", async (c) => {
    const { orgId } = c.get("worker");
    const [connection, inUse, latest, coverage, exceptions] = await Promise.all([
      store.connection(orgId),
      store.inUse(orgId),
      store.latest(orgId),
      use.coverage(orgId),
      exceptionsFor(c.get("worker")),
    ]);
    const published = inUse?.version.version
      ? await store.summary(orgId, inUse.version.version)
      : null;
    const newer = latest && latest.number > (published?.number ?? 0) ? latest : null;
    const changes = newer?.status === "draft" ? await store.changes(orgId, newer.number) : null;
    return c.json({
      // The repo the rules in use came from, or the one connected before any are.
      repo: published?.repo ?? connection?.repo ?? null,
      branch: published?.branch ?? connection?.branch ?? null,
      repoLink: published || connection ? inRepo(published?.repo ?? connection?.repo ?? "") : null,
      lastSyncedAt: connection?.lastSyncedAt ?? null,
      lastTriedAt: connection?.lastTriedAt ?? null,
      lastProblem: connection?.lastProblem ?? null,
      inUse: published && {
        number: published.number,
        commit: published.commit,
        commitLink: inRepo(published.repo, `/commit/${published.commit}`),
        publishedBy: published.publishedBy,
        publishedAt: published.publishedAt,
      },
      // A newer version, not in use yet. A broken one can't be published until its files are fixed.
      waiting: newer && {
        number: newer.number,
        status: newer.status,
        loadedBy: newer.loadedBy,
        loadedAt: newer.loadedAt,
        problems: newer.problems.length,
        added: changes?.added.length ?? null,
        changed: changes?.changed.length ?? null,
        removed: changes?.removed.length ?? null,
      },
      rules: (inUse?.rules ?? []).map(({ id, name, owner, type, strength, text }) => ({
        ...{ id, name, owner, type, strength, text },
        coverage: coverage(id),
        exceptions: exceptions(id),
      })),
    });
  });

  // The blueprints and the roadmap, to read in the Architecture library.
  on("GET", "/library", "rules.read", async (c) => {
    const { orgId } = c.get("worker");
    const version = (await store.inUse(orgId))?.version;
    const pages = version?.version ? await store.pages(orgId, version.version) : null;
    return c.json(
      (pages ?? []).map((page) => ({
        ...page,
        // The file as it was when this version loaded.
        link: inRepo(
          version?.source ?? UPLOADED,
          `/blob/${version?.commit ?? ""}/${page.path.split("/").map(encodeURIComponent).join("/")}`,
        ),
      })),
    );
  });

  on("GET", "/standards/:rule", "rules.read", async (c) => {
    const worker = c.get("worker");
    const { orgId, roles, teams } = worker;
    const inUse = await store.inUse(orgId);
    const rule = inUse?.rules.find((each) => each.id === c.req.param("rule"));
    if (!inUse || !rule) return c.json({ error: "No such rule in use." }, 404);
    // A reviewer or a named architect opens any design, and a project team only its own. A rules owner opens
    // none, so there the list is null.
    const all = reviews({ roles });
    const some = roles.includes("project_team");
    const file = rule.path.split("/").map(encodeURIComponent).join("/");
    return c.json({
      ...rule,
      version: inUse.version.version,
      // The file as it was when this version loaded.
      link: inRepo(inUse.version.source, `/blob/${inUse.version.commit ?? ""}/${file}`),
      coverage: (await use.coverage(orgId))(rule.id),
      exceptions: (await exceptionsFor(worker))(rule.id),
      // The records it was found in, for someone who can read the decision log.
      findings: can(roles, "decisions.read")
        ? await use.findings(orgId, rule.id, decisionsSeen(worker))
        : null,
      openReviews:
        all || some
          ? await use.open(orgId, rule.id, all ? undefined : teams.map((team) => team.id))
          : null,
    });
  });
}

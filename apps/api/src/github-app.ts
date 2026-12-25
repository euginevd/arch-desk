import { randomBytes } from "node:crypto";
import { jwtVerify, SignJWT } from "jose";
import { z } from "zod";
import type { Sealer } from "./crypto.ts";
import type { Db } from "./db.ts";
import { type AppRepo, type GitHub, type GitHubApp, githubApp, gitHubWeb } from "./github.ts";

// Connect GitHub: an administrator makes the organisation's own GitHub App from here. arch-desk
// fills in GitHub's form, the person presses Create there, and GitHub gives this server the key for a
// code that works once. Nobody copies a key, and the browser never sees one.
// https://docs.github.com/en/apps/sharing-github-apps/registering-a-github-app-from-a-manifest

/** An organisation's own GitHub App, or null before there is one. */
export type GitHubFor = (orgId: string) => Promise<GitHub | null>;

/** What the person does next. */
export type NextStep =
  /** Say which repo, of those it was given on GitHub. `url` is where to give it others. */
  | { step: "choose"; repos: AppRepo[]; url: string }
  /** Install the app and pick the repo, on its own page at GitHub. */
  | { step: "install"; url: string }
  /** Make the app. The browser posts `manifest` to `url`, because GitHub takes nothing else. */
  | { step: "create"; url: string; manifest: string };

/** It can't go on, in words for the person. */
export class GitHubRefused extends Error {}

const TTL = "1h";
const AUDIENCE = "arch-desk/github-app";
/** GitHub's own limit for an app's name. */
const NAME_MAX = 34;
/** What GitHub gives for the code. It sends more, such as a client secret, and none of it is kept. */
const Made = z.object({
  id: z.number().int().positive(),
  slug: z.string().regex(/^[a-z0-9-]+$/),
  pem: z.string().min(1),
  owner: z.object({ login: z.string().min(1) }),
});
/** An account on GitHub: a person or an organisation. */
export const GITHUB_ACCOUNT = /^[A-Za-z0-9-]{1,39}$/;
const Account = z.object({ login: z.string(), type: z.string() });

interface AppRow {
  app_id: string;
  slug: string;
  owner: string;
  sealed_key: string;
}

/** What the key is sealed to, so one copied to another organisation won't open. */
const sealedTo = (orgId: string) => `github-app:${orgId}`;

export function githubApps(
  db: Db,
  { sealer, apiUrl }: { sealer: Sealer | null; apiUrl?: string | undefined },
) {
  async function mine(orgId: string): Promise<{ app: GitHubApp; owner: string } | null> {
    if (!sealer) return null;
    const { rows } = await db.query<AppRow>(
      "SELECT app_id, slug, owner, sealed_key FROM github_apps WHERE org_id = $1",
      [orgId],
    );
    const row = rows[0];
    if (!row) return null;
    let privateKey: string;
    try {
      privateKey = sealer.open(row.sealed_key, sealedTo(orgId));
    } catch {
      // ENDPOINT_KEY has changed since. It's as if there was no app, so they can connect again.
      return null;
    }
    return {
      owner: row.owner,
      app: githubApp({ appId: row.app_id, slug: row.slug, privateKey, apiUrl }),
    };
  }
  return {
    mine,
    app: (async (orgId) => (await mine(orgId))?.app ?? null) satisfies GitHubFor,

    async keep(orgId: string, made: z.infer<typeof Made>, byId: string): Promise<void> {
      if (!sealer) throw new GitHubRefused("This server has no ENDPOINT_KEY to keep the key with.");
      const sealed = sealer.seal(made.pem, sealedTo(orgId));
      await db.transaction(async (tx) => {
        await tx.query(
          `INSERT INTO github_apps (org_id, app_id, slug, owner, sealed_key, made_by)
           VALUES ($1, $2, $3, $4, $5, $6)
           ON CONFLICT (org_id) DO UPDATE
             SET app_id = EXCLUDED.app_id, slug = EXCLUDED.slug, owner = EXCLUDED.owner,
                 sealed_key = EXCLUDED.sealed_key, made_by = EXCLUDED.made_by, made_at = now()`,
          [orgId, String(made.id), made.slug, made.owner.login, sealed, byId],
        );
        await tx.query(
          "INSERT INTO audit_log (actor_id, org_id, action, detail) VALUES ($1, $2, 'rules.github-app', $3::jsonb)",
          [byId, orgId, JSON.stringify({ app: made.slug, owner: made.owner.login })],
        );
      });
    },
  };
}

interface Asked {
  orgId: string;
  byId: string;
}

/** Setting the app up. `secret` signs the state that ties GitHub's answer to who asked. */
export function connectGitHub(
  db: Db,
  settings: { sealer: Sealer | null; secret: string; apiUrl?: string | undefined },
) {
  const apps = githubApps(db, settings);
  const api = (settings.apiUrl ?? "https://api.github.com").replace(/\/$/, "");
  const web = gitHubWeb(settings.apiUrl);
  const key = new TextEncoder().encode(settings.secret);
  const call = (path: string, method = "GET") =>
    fetch(`${api}${path}`, {
      method,
      headers: {
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "arch-desk",
      },
      redirect: "error",
      signal: AbortSignal.timeout(15_000),
    });

  /** The account by this name, and whether it's a person's or an organisation's. */
  async function accountOf(name: string) {
    const response = await call(`/users/${encodeURIComponent(name)}`);
    if (response.status === 404) {
      throw new GitHubRefused(`GitHub has no account called ${name}. Check the name.`);
    }
    if (!response.ok) throw new GitHubRefused("GitHub isn't answering for now. Try later.");
    return Account.parse(await response.json());
  }

  return {
    /**
     * What's left to do before arch-desk can read a repo. `account` is the company account that
     * owns it. With none, it's the person's own, or the one that's connected already. `origin` is
     * where they're using arch-desk.
     */
    async next({
      orgId,
      byId,
      account,
      origin,
    }: Asked & { account?: string | undefined; origin: string }): Promise<NextStep> {
      if (!settings.sealer) {
        throw new GitHubRefused("This server has no ENDPOINT_KEY, so it can't keep GitHub's key.");
      }
      const mine = await apps.mine(orgId);
      const same = !account || mine?.owner.toLowerCase() === account.toLowerCase();
      // One that was deleted on GitHub, or belongs to another account, can't be used.
      const about = mine && same ? await mine.app.about() : null;
      if (mine && about) {
        const url = `${web}/apps/${about.slug}/installations/new`;
        const repos = await mine.app.repos();
        return repos.length ? { step: "choose", repos, url } : { step: "install", url };
      }
      const owner = account ? await accountOf(account) : null;
      const state = await new SignJWT({ org: orgId })
        .setProtectedHeader({ alg: "HS256" })
        .setAudience(AUDIENCE)
        .setSubject(byId)
        .setIssuedAt()
        .setExpirationTime(TTL)
        .sign(key);
      const unique = randomBytes(2).toString("hex");
      const name = `arch-desk${owner ? `-${owner.login}` : ""}`.slice(
        0,
        NAME_MAX - unique.length - 1,
      );
      const at =
        owner?.type === "Organization"
          ? `/organizations/${encodeURIComponent(owner.login)}/settings/apps/new`
          : "/settings/apps/new";
      return {
        step: "create",
        url: `${web}${at}?state=${state}`,
        // No webhook, and nothing but reading files. Only its own account can install it.
        manifest: JSON.stringify({
          name: `${name.replace(/-+$/, "")}-${unique}`,
          url: origin,
          description: "Lets arch-desk read the repo with our architecture standards.",
          redirect_url: `${origin}/admin?github=created`,
          setup_url: `${origin}/admin?github=installed`,
          setup_on_update: true,
          public: false,
          default_permissions: { contents: "read", metadata: "read" },
          default_events: [],
        }),
      };
    },

    /** Back from GitHub with a code: swaps it for the app's key, and keeps that sealed. */
    async made({ orgId, byId, code, state }: Asked & { code: string; state: string }) {
      const asked = await jwtVerify(state, key, { audience: AUDIENCE }).catch(() => null);
      if (asked?.payload.sub !== byId || asked.payload["org"] !== orgId) {
        throw new GitHubRefused(
          "That took too long, or someone else began it. Press Connect GitHub again.",
        );
      }
      const response = await call(`/app-manifests/${encodeURIComponent(code)}/conversions`, "POST");
      if (!response.ok) {
        throw new GitHubRefused("GitHub didn't accept that. Press Connect GitHub again.");
      }
      const made = Made.parse(await response.json());
      await apps.keep(orgId, made, byId);
      return { url: `${web}/apps/${made.slug}/installations/new` };
    },
  };
}
export type ConnectGitHub = ReturnType<typeof connectGitHub>;

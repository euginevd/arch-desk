import { createPrivateKey, type KeyObject } from "node:crypto";
import type { RepoReader, RepoScope, RulesReader } from "@arch-desk/engine";
import { SignJWT } from "jose";
import { z } from "zod";

// Reads a customer's repository through their own GitHub App (github-app.ts), installed on that one
// repository. No personal tokens: the API signs as the app, finds the installation, and takes a
// short-lived token scoped to the one repository, read only.

// A repo called "." or ".." would be read as a folder in GitHub's own address.
export const REPO_NAME = /^[A-Za-z0-9-]{1,39}\/(?!\.{1,2}$)[A-Za-z0-9._-]{1,100}$/;
// A branch, tag or commit. No "..", no part that's only ".", no leading "-" or "/", nothing a URL would read as a path.
export const REPO_REF = /^(?!.*\.\.)(?!(?:.*\/)?\.(?:\/|$))(?![-/])[A-Za-z0-9._/-]{1,200}$/;

/** The repository isn't there, or the app isn't installed on it. */
export class NotInstalled extends Error {}
/** The branch, tag or commit isn't in the repository. */
export class NoSuchRef extends Error {}
/** GitHub won't answer more calls for now. Without an app, it allows only a few each hour. */
export class TooManyCalls extends Error {}

/** An organisation's rules at one commit. */
export interface RulesSource {
  commit: string;
  reader: RulesReader;
}

export interface GitHub {
  /** Where the customer installs the app. */
  installUrl: string;
  /** The app's installation on the repository, or NotInstalled. */
  installation(fullName: string): Promise<number>;
  /** The commit a ref points at now, or NoSuchRef. */
  commit(fullName: string, ref: string, installationId: number): Promise<string>;
  /**
   * What the reviewers read: the commit, its top-level entries, the README, and a reader the
   * mapper opens files with, at that commit only.
   */
  scope(fullName: string, ref: string, installationId: number): Promise<RepoScope>;
  /** An organisation's rules at the commit the ref points at now, read only. */
  rules(fullName: string, ref: string, installationId: number): Promise<RulesSource>;
}

/** The app itself, for setting it up. */
export interface GitHubApp extends GitHub {
  /** What it's called on GitHub now, or null when it's been deleted there. */
  about(): Promise<{ slug: string } | null>;
  /** The repos it was given on GitHub, by name. */
  repos(): Promise<AppRepo[]>;
}

export interface AppRepo {
  name: string;
  /** Its main branch, whatever that's called. */
  branch: string;
}

/** Reads a public repository's rules with no app and no token. Only the sample is read like this. */
export interface PublicGitHub {
  rules(fullName: string, ref: string): Promise<RulesSource>;
}

export interface GitHubAppSettings {
  appId: string;
  /** The app's private key, PEM (GitHub gives PKCS#1; PKCS#8 works too). */
  privateKey: string;
  slug: string;
  apiUrl?: string | undefined;
}

const README_MAX = 64_000;
/** The most of one file the mapper is given; the engine clips it further. */
const FILE_MAX = 200_000;
const About = z.object({ slug: z.string().regex(/^[a-z0-9-]+$/) });
/** Someone can give the app every repo they have. This many is plenty to pick from. */
const MOST_REPOS = 300;
const PAGE = 100;
const Installations = z.array(z.object({ id: z.number().int().positive() }));
const Repositories = z.object({
  repositories: z.array(z.object({ full_name: z.string(), default_branch: z.string() })),
});
const Installation = z.object({ id: z.number().int().positive() });
const AccessToken = z.object({ token: z.string().min(1) });
const Commit = z.object({ sha: z.string().regex(/^[0-9a-f]{40}$/) });
const Contents = z.array(
  z.object({ name: z.string(), type: z.string(), size: z.number().optional() }),
);

const RAW = { Accept: "application/vnd.github.raw+json" };

const fail = (what: string, response: Response) =>
  response.status === 429 || response.headers.get("x-ratelimit-remaining") === "0"
    ? new TooManyCalls("GitHub has had too many calls from here.")
    : new Error(`GitHub refused ${what}: ${String(response.status)} ${response.statusText}`.trim());

const repoUrl = (fullName: string) => {
  if (!REPO_NAME.test(fullName)) throw new NotInstalled(`Not a repository name: ${fullName}`);
  return `/repos/${fullName}`;
};

const encoded = (path: string) => {
  const parts = path.split("/");
  // The address would climb out of this repo's own files. A model can ask for a path like that.
  if (parts.some((part) => part === "." || part === "..")) {
    throw new Error("Not a path inside the repository");
  }
  return parts.map(encodeURIComponent).join("/");
};

type Get = (path: string, headers?: Record<string, string>) => Promise<Response>;

/** The rules folders at one commit. `file` gets one file's text. */
function rulesReader(
  get: Get,
  fullName: string,
  commit: string,
  file: (path: string) => Promise<Response>,
): RulesReader {
  return {
    async list(folder) {
      const response = await get(
        `${repoUrl(fullName)}/contents${folder ? `/${encoded(folder)}` : ""}?ref=${commit}`,
      );
      if (response.status === 404) return "missing";
      if (!response.ok) throw fail("the file list", response);
      const body: unknown = await response.json();
      if (!Array.isArray(body)) return "not-a-folder";
      return Contents.parse(body).map(({ name, type, size }) => ({
        name,
        type:
          type === "dir"
            ? ("folder" as const)
            : type === "file"
              ? ("file" as const)
              : type === "symlink"
                ? ("link" as const)
                : ("other" as const),
        size,
      }));
    },
    // Whole or not at all: a file cut short could still look like a rule.
    async read(path) {
      const response = await file(path);
      if (!response.ok) throw fail(`the file ${path}`, response);
      return response.text();
    },
  };
}

const DROPPED = new Set([
  "ECONNRESET",
  "EPIPE",
  "ETIMEDOUT",
  "UND_ERR_SOCKET",
  "UND_ERR_CONNECT_TIMEOUT",
]);

/** Whether the connection broke before GitHub answered. An answer, even a refusal, isn't this. */
export const connectionDropped = (error: unknown): boolean =>
  error instanceof TypeError &&
  error.cause instanceof Error &&
  "code" in error.cause &&
  DROPPED.has(String(error.cause.code));

/**
 * Reads again when the connection drops. One set of rules is a call for each file, so one drop in
 * all of those would fail the lot. Only for a GET, which changes nothing.
 */
async function readAgain(read: () => Promise<Response>, tries = 4): Promise<Response> {
  for (let tried = 1; ; tried++) {
    try {
      return await read();
    } catch (error) {
      if (tried >= tries || !connectionDropped(error)) throw error;
      await new Promise((resolve) => setTimeout(resolve, 150 * 2 ** (tried - 1)));
    }
  }
}

/** Reads public repositories with no sign-in. It sends no key, so it can't open a private one. */
export function publicGitHub(settings: { apiUrl?: string; rawUrl?: string } = {}): PublicGitHub {
  const api = (settings.apiUrl ?? "https://api.github.com").replace(/\/$/, "");
  // The API allows 60 calls an hour without a token, which one set of rules can use up. So files
  // come from GitHub's file host. Another GitHub server may not have one, so there the API is used.
  const raw = settings.rawUrl ?? (settings.apiUrl ? null : "https://raw.githubusercontent.com");
  const open = (url: string, headers: Record<string, string>) =>
    readAgain(() =>
      fetch(url, {
        headers: { "User-Agent": "arcvault-desk", ...headers },
        redirect: "error",
        signal: AbortSignal.timeout(15_000),
      }),
    );
  const get: Get = (path, headers = {}) =>
    open(`${api}${path}`, {
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      ...headers,
    });

  return {
    async rules(fullName, ref) {
      if (!REPO_REF.test(ref)) throw new NoSuchRef(`Not a branch, tag or commit: ${ref}`);
      const response = await get(`${repoUrl(fullName)}/commits/${encodeURIComponent(ref)}`);
      // GitHub says 404 for a repository that's private or isn't there, and 422 for a missing ref.
      if (response.status === 404) throw new NotInstalled(`${fullName} isn't a public repository.`);
      if (response.status === 422) {
        throw new NoSuchRef(`${fullName} has no branch, tag or commit ${ref}.`);
      }
      if (!response.ok) throw fail("the commit", response);
      const commit = Commit.parse(await response.json()).sha;
      const file = (path: string) =>
        raw
          ? open(`${raw}/${fullName}/${commit}/${encoded(path)}`, {})
          : get(`${repoUrl(fullName)}/contents/${encoded(path)}?ref=${commit}`, RAW);
      return { commit, reader: rulesReader(get, fullName, commit, file) };
    },
  };
}

export function githubApp(settings: GitHubAppSettings): GitHubApp {
  const api = (settings.apiUrl ?? "https://api.github.com").replace(/\/$/, "");
  const key: KeyObject = createPrivateKey(settings.privateKey);

  async function appJwt(): Promise<string> {
    const now = Math.floor(Date.now() / 1000);
    return new SignJWT({})
      .setProtectedHeader({ alg: "RS256" })
      .setIssuer(settings.appId)
      .setIssuedAt(now - 60)
      .setExpirationTime(now + 9 * 60)
      .sign(key);
  }

  async function call(
    path: string,
    auth: string,
    init: Omit<RequestInit, "headers"> & { headers?: Record<string, string> } = {},
  ): Promise<Response> {
    return fetch(`${api}${path}`, {
      ...init,
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${auth}`,
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "arcvault-desk",
        ...init.headers,
      },
      redirect: "error",
      signal: AbortSignal.timeout(15_000),
    });
  }

  /** A token for the one repository, contents and metadata read only. */
  async function repoToken(fullName: string, installationId: number): Promise<string> {
    const response = await call(
      `/app/installations/${String(installationId)}/access_tokens`,
      await appJwt(),
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          repositories: [fullName.split("/")[1]],
          permissions: { contents: "read", metadata: "read" },
        }),
      },
    );
    if (response.status === 404 || response.status === 422) {
      throw new NotInstalled(`The app isn't installed on ${fullName}.`);
    }
    if (!response.ok) throw fail("a repository token", response);
    return AccessToken.parse(await response.json()).token;
  }

  /** A token that only sees what repos there are, not what's in them. */
  async function listToken(installationId: number): Promise<string> {
    const response = await call(
      `/app/installations/${String(installationId)}/access_tokens`,
      await appJwt(),
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ permissions: { metadata: "read" } }),
      },
    );
    if (!response.ok) throw fail("the list of repositories", response);
    return AccessToken.parse(await response.json()).token;
  }

  async function commitWith(token: string, fullName: string, ref: string): Promise<string> {
    if (!REPO_REF.test(ref)) throw new NoSuchRef(`Not a branch, tag or commit: ${ref}`);
    const response = await call(`${repoUrl(fullName)}/commits/${encodeURIComponent(ref)}`, token);
    if (response.status === 404 || response.status === 422) {
      throw new NoSuchRef(`${fullName} has no branch, tag or commit ${ref}.`);
    }
    if (!response.ok) throw fail("the commit", response);
    return Commit.parse(await response.json()).sha;
  }

  return {
    installUrl: `https://github.com/apps/${settings.slug}/installations/new`,

    async about() {
      const response = await call("/app", await appJwt());
      if (response.status === 401 || response.status === 404) return null;
      if (!response.ok) throw fail("the app", response);
      return About.parse(await response.json());
    },

    async repos() {
      const installed = await call("/app/installations", await appJwt());
      if (!installed.ok) throw fail("where the app is installed", installed);
      const found: AppRepo[] = [];
      for (const { id } of Installations.parse(await installed.json())) {
        const token = await listToken(id);
        for (let page = 1; found.length < MOST_REPOS; page++) {
          const response = await call(
            `/installation/repositories?per_page=${String(PAGE)}&page=${String(page)}`,
            token,
          );
          if (!response.ok) throw fail("the list of repositories", response);
          const { repositories } = Repositories.parse(await response.json());
          found.push(
            ...repositories.map((each) => ({ name: each.full_name, branch: each.default_branch })),
          );
          if (repositories.length < PAGE) break;
        }
      }
      return found.slice(0, MOST_REPOS).sort((a, b) => a.name.localeCompare(b.name));
    },

    async installation(fullName) {
      const response = await call(`${repoUrl(fullName)}/installation`, await appJwt());
      if (response.status === 404) {
        throw new NotInstalled(`The app isn't installed on ${fullName}.`);
      }
      if (!response.ok) throw fail("the installation", response);
      return Installation.parse(await response.json()).id;
    },

    async commit(fullName, ref, installationId) {
      return commitWith(await repoToken(fullName, installationId), fullName, ref);
    },

    async scope(fullName, ref, installationId) {
      const token = await repoToken(fullName, installationId);
      const commit = await commitWith(token, fullName, ref);
      const listing = await call(`${repoUrl(fullName)}/contents?ref=${commit}`, token);
      if (!listing.ok) throw fail("the file list", listing);
      const files = Contents.parse(await listing.json()).map((entry) => entry.name);
      const readme = await call(`${repoUrl(fullName)}/readme?ref=${commit}`, token, {
        headers: { Accept: "application/vnd.github.raw+json" },
      });
      if (!readme.ok && readme.status !== 404) throw fail("the README", readme);
      const text = readme.ok ? (await readme.text()).slice(0, README_MAX) : null;
      const contents = (at: string) => `${repoUrl(fullName)}/contents/${encoded(at)}?ref=${commit}`;
      const reader: RepoReader = {
        async list(at) {
          const response = await call(contents(at), token);
          if (response.status === 404) return [];
          if (!response.ok) throw fail("the file list", response);
          const body: unknown = await response.json();
          if (!Array.isArray(body)) return [];
          return Contents.parse(body).map((entry) => ({
            name: entry.name,
            type: entry.type === "dir" ? ("dir" as const) : ("file" as const),
          }));
        },
        async read(at) {
          const response = await call(contents(at), token, {
            headers: { Accept: "application/vnd.github.raw+json" },
          });
          if (response.status === 404) throw new Error(`There's no file ${at} at this commit.`);
          if (!response.ok) throw fail(`the file ${at}`, response);
          return (await response.text()).slice(0, FILE_MAX);
        },
      };
      return { fullName, ref, commit, files, readme: text, reader };
    },

    async rules(fullName, ref, installationId) {
      const token = await repoToken(fullName, installationId);
      const commit = await commitWith(token, fullName, ref);
      const get: Get = (path, headers) => call(path, token, { headers });
      const file = (path: string) =>
        get(`${repoUrl(fullName)}/contents/${encoded(path)}?ref=${commit}`, RAW);
      return { commit, reader: rulesReader(get, fullName, commit, file) };
    },
  };
}

/** Where people open a repo in a browser. GitHub Enterprise serves its API from the same host. */
export const gitHubWeb = (apiUrl?: string): string =>
  apiUrl && new URL(apiUrl).host !== "api.github.com"
    ? new URL(apiUrl).origin
    : "https://github.com";

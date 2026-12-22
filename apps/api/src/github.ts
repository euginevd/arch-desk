import { createPrivateKey, type KeyObject } from "node:crypto";
import type { RepoReader, RepoScope } from "@arch-desk/engine";
import { SignJWT } from "jose";
import { z } from "zod";

// Reads a customer's repository through the ArcVault desk GitHub App, installed on that one
// repository. No personal tokens: the API signs as the app, finds the installation, and takes a
// short-lived token scoped to the one repository, read only.

export const REPO_NAME = /^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}$/;
// A branch, tag or commit. No "..", no leading "-" or "/", nothing a URL would read as a path.
export const REPO_REF = /^(?!.*\.\.)(?![-/])[A-Za-z0-9._/-]{1,200}$/;

/** The repository isn't there, or the app isn't installed on it. */
export class NotInstalled extends Error {}
/** The branch, tag or commit isn't in the repository. */
export class NoSuchRef extends Error {}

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
}

export interface GitHubAppSettings {
  appId: string;
  /** The app's private key, PEM (GitHub gives PKCS#1; PKCS#8 works too). */
  privateKey: string;
  slug: string;
  apiUrl?: string;
}

const README_MAX = 64_000;
/** The most of one file the mapper is given; the engine clips it further. */
const FILE_MAX = 200_000;
const Installation = z.object({ id: z.number().int().positive() });
const AccessToken = z.object({ token: z.string().min(1) });
const Commit = z.object({ sha: z.string().regex(/^[0-9a-f]{40}$/) });
const Contents = z.array(z.object({ name: z.string(), type: z.string() }));

export function githubApp(settings: GitHubAppSettings): GitHub {
  const api = (settings.apiUrl ?? "https://api.github.com").replace(/\/$/, "");
  // An .env file holds the key on one line, with \n for each line break.
  const key: KeyObject = createPrivateKey(settings.privateKey.replace(/\\n/g, "\n"));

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

  const fail = (what: string, response: Response) =>
    new Error(`GitHub refused ${what}: ${String(response.status)} ${response.statusText}`.trim());

  const path = (fullName: string) => {
    if (!REPO_NAME.test(fullName)) throw new NotInstalled(`Not a repository name: ${fullName}`);
    return `/repos/${fullName}`;
  };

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

  async function commitWith(token: string, fullName: string, ref: string): Promise<string> {
    if (!REPO_REF.test(ref)) throw new NoSuchRef(`Not a branch, tag or commit: ${ref}`);
    const response = await call(`${path(fullName)}/commits/${encodeURIComponent(ref)}`, token);
    if (response.status === 404 || response.status === 422) {
      throw new NoSuchRef(`${fullName} has no branch, tag or commit ${ref}.`);
    }
    if (!response.ok) throw fail("the commit", response);
    return Commit.parse(await response.json()).sha;
  }

  return {
    installUrl: `https://github.com/apps/${settings.slug}/installations/new`,

    async installation(fullName) {
      const response = await call(`${path(fullName)}/installation`, await appJwt());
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
      const listing = await call(`${path(fullName)}/contents?ref=${commit}`, token);
      if (!listing.ok) throw fail("the file list", listing);
      const files = Contents.parse(await listing.json()).map((entry) => entry.name);
      const readme = await call(`${path(fullName)}/readme?ref=${commit}`, token, {
        headers: { Accept: "application/vnd.github.raw+json" },
      });
      if (!readme.ok && readme.status !== 404) throw fail("the README", readme);
      const text = readme.ok ? (await readme.text()).slice(0, README_MAX) : null;
      const contents = (at: string) =>
        `${path(fullName)}/contents/${at.split("/").map(encodeURIComponent).join("/")}?ref=${commit}`;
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
  };
}

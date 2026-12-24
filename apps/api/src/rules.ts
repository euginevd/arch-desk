import {
  diffRules,
  type LoadedRules,
  type LoadedSystems,
  loadPagesFrom,
  loadRulesFrom,
  loadSystemsFrom,
  type RulesDiff,
} from "@arch-desk/engine";
import {
  type LibraryPage,
  LibraryPageSchema,
  type Rule,
  RuleSchema,
  type RulesVersion,
  type System,
  SystemSchema,
} from "@arch-desk/schemas";
import { z } from "zod";
import type { Db } from "./db.ts";
import { secretJson } from "./vault.ts";
import {
  connectionDropped,
  NoSuchRef,
  NotInstalled,
  type RulesSource,
  TooManyCalls,
} from "./github.ts";
import type { ConnectGitHub, GitHubFor } from "./github-app.ts";
import { type Sent, uploadedRules } from "./rules-upload.ts";

// An organisation's own rules: the repo they come from, each version loaded, and the one in use.
// Git is where rules change. Here they're only read, checked, saved and published.

export interface RulesConnection {
  repo: string;
  branch: string;
  /**
   * How it's read: through the GitHub App, or from files someone uploaded. "none" is a repo that was
   * connected before the app was needed. It has to be connected again.
   */
  access: "app" | "upload" | "none";
  connectedBy: string;
  connectedAt: string;
  /** The last sync that worked. */
  lastSyncedAt: string | null;
  /** The last sync anyone started, and why it failed. A null problem means it worked. */
  lastTriedAt: string | null;
  lastProblem: string | null;
}

export type RulesStatus = "draft" | "broken" | "published" | "superseded";

/** One version, without its rules. */
export interface RulesVersionSummary {
  number: number;
  repo: string;
  branch: string;
  commit: string;
  status: RulesStatus;
  ruleCount: number;
  /** Systems in its list, or null when it was loaded before arch-desk read them. */
  systemCount: number | null;
  problems: string[];
  loadedBy: string;
  loadedAt: string;
  publishedBy: string | null;
  publishedAt: string | null;
}

export interface RulesVersionDetail extends RulesVersionSummary {
  rules: Rule[];
}

/** What a review takes: the published rules, and the reference its record names them by. */
export interface RulesInUse {
  version: RulesVersion;
  rules: Rule[];
}

/** The list of systems that came with one version of the rules. */
export interface SystemsVersion {
  systems: System[];
  /** Files that couldn't be read. They're left out of the list, never guessed at. */
  problems: string[];
}

/** Why the rules can't be connected, loaded or published, in words for the person. */
export class RulesRefused extends Error {
  readonly reason: RefusalReason;
  constructor(reason: RefusalReason, message: string) {
    super(message);
    this.reason = reason;
  }
}
export type RefusalReason =
  | "not-connected"
  | "no-access"
  | "no-branch"
  | "no-version"
  | "broken"
  | "not-a-draft"
  | "too-old"
  | "changed-meanwhile"
  | "try-later";

interface ConnectionRow {
  repo_full_name: string;
  branch: string;
  installation_id: string | number | null;
  connected_by_name: string;
  connected_at: Date;
  last_synced_at: Date | null;
  last_tried_at: Date | null;
  last_problem: string | null;
}

interface VersionRow {
  number: number;
  repo_full_name: string;
  branch: string;
  commit_sha: string;
  status: RulesStatus;
  rule_count: number;
  system_count: number | null;
  problems: string[];
  loaded_by_name: string;
  loaded_at: Date;
  published_by_name: string | null;
  published_at: Date | null;
}

const iso = (value: Date) => new Date(value).toISOString();

const SYNCED = `
  UPDATE rules_connections SET last_synced_at = now(), last_tried_at = now(), last_problem = NULL
   WHERE org_id = $1`;

const SELECT_VERSION = `
  SELECT v.number, v.repo_full_name, v.branch, v.commit_sha, v.status, v.problems,
         jsonb_array_length(v.rules) AS rule_count,
         jsonb_array_length(v.systems) AS system_count, v.loaded_at, v.published_at,
         loader.name AS loaded_by_name, publisher.name AS published_by_name
    FROM rules_versions v
    JOIN people loader ON loader.id = v.loaded_by
    LEFT JOIN people publisher ON publisher.id = v.published_by`;

const toSummary = (row: VersionRow): RulesVersionSummary => ({
  number: row.number,
  repo: row.repo_full_name,
  branch: row.branch,
  commit: row.commit_sha,
  status: row.status,
  ruleCount: row.rule_count,
  systemCount: row.system_count,
  problems: row.problems,
  loadedBy: row.loaded_by_name,
  loadedAt: iso(row.loaded_at),
  publishedBy: row.published_by_name,
  publishedAt: row.published_at ? iso(row.published_at) : null,
});

/** Where the rules are read from. Only the sync uses the installation's number. */
interface Source {
  repo: string;
  branch: string;
  installationId: number | null;
}

/** Where uploaded standards say they came from. It has no owner/name, so it's never taken for a repo. */
export const UPLOADED = "Uploaded files";
const UPLOAD: Source = { repo: UPLOADED, branch: "", installationId: null };

const accessOf = ({ repo, installationId }: Source): RulesConnection["access"] =>
  repo === UPLOADED ? "upload" : installationId === null ? "none" : "app";

/** What a version changes, with the rules themselves, so a person can read before and after. */
export interface RulesChanges {
  /** The version it's compared with: the one in use, or null when none is. */
  from: number | null;
  to: number;
  added: Rule[];
  changed: { before: Rule; after: Rule }[];
  removed: Rule[];
}

export function rules(db: Db) {
  const audit = (
    tx: Db,
    byId: string,
    orgId: string,
    action: string,
    detail: Record<string, unknown>,
  ) =>
    tx.query(
      "INSERT INTO audit_log (actor_id, org_id, action, detail) VALUES ($1, $2, $3, $4::jsonb)",
      [byId, orgId, action, JSON.stringify(detail)],
    );

  /**
   * The source, with its row locked until the transaction ends. Saving and publishing both take
   * it first, so two people can't number or publish a version at the same moment.
   */
  async function lock(tx: Db, orgId: string): Promise<Source | null> {
    const { rows } = await tx.query<ConnectionRow>(
      `SELECT repo_full_name, branch, installation_id FROM rules_connections
        WHERE org_id = $1 FOR UPDATE`,
      [orgId],
    );
    return rows[0] ? toSource(rows[0]) : null;
  }

  const toSource = (row: ConnectionRow): Source => ({
    repo: row.repo_full_name,
    branch: row.branch,
    installationId: row.installation_id === null ? null : Number(row.installation_id),
  });

  async function latest(from: Db, orgId: string) {
    const { rows } = await from.query<VersionRow>(
      `${SELECT_VERSION} WHERE v.org_id = $1 ORDER BY v.number DESC LIMIT 1`,
      [orgId],
    );
    return rows[0] ? toSummary(rows[0]) : null;
  }

  async function version(orgId: string, number: number): Promise<RulesVersionDetail | null> {
    const found = await summary(orgId, number);
    return found && withRules(orgId, found);
  }

  async function withRules(orgId: string, summary: RulesVersionSummary) {
    const { rows } = await db.query<{ rules: unknown }>(
      "SELECT rules FROM rules_versions WHERE org_id = $1 AND number = $2",
      [orgId, summary.number],
    );
    return { ...summary, rules: z.array(RuleSchema).parse(rows[0]?.rules) };
  }

  /** One version, without its rules. */
  async function summary(orgId: string, number: number): Promise<RulesVersionSummary | null> {
    const { rows } = await db.query<VersionRow>(
      `${SELECT_VERSION} WHERE v.org_id = $1 AND v.number = $2`,
      [orgId, number],
    );
    return rows[0] ? toSummary(rows[0]) : null;
  }

  return {
    latest: (orgId: string) => latest(db, orgId),
    summary,
    version,

    /** The list of systems read with this version. Empty when the repo has none. */
    async systems(orgId: string, number: number): Promise<SystemsVersion> {
      const { rows } = await db.query<{ systems: unknown; system_problems: string[] }>(
        "SELECT systems, system_problems FROM rules_versions WHERE org_id = $1 AND number = $2",
        [orgId, number],
      );
      return {
        systems: z.array(SystemSchema).parse(rows[0]?.systems ?? []),
        problems: rows[0]?.system_problems ?? [],
      };
    },

    /** The blueprints and the roadmap read with this version. Null when nobody has read them yet. */
    async pages(orgId: string, number: number): Promise<LibraryPage[] | null> {
      const { rows } = await db.query<{ pages: unknown }>(
        "SELECT pages FROM rules_versions WHERE org_id = $1 AND number = $2",
        [orgId, number],
      );
      return z
        .array(LibraryPageSchema)
        .nullable()
        .parse(rows[0]?.pages ?? null);
    },

    async connection(orgId: string): Promise<RulesConnection | null> {
      const { rows } = await db.query<ConnectionRow>(
        `SELECT c.*, p.name AS connected_by_name
           FROM rules_connections c JOIN people p ON p.id = c.connected_by
          WHERE c.org_id = $1`,
        [orgId],
      );
      const row = rows[0];
      if (!row) return null;
      return {
        repo: row.repo_full_name,
        branch: row.branch,
        access: accessOf(toSource(row)),
        connectedBy: row.connected_by_name,
        connectedAt: iso(row.connected_at),
        lastSyncedAt: row.last_synced_at ? iso(row.last_synced_at) : null,
        lastTriedAt: row.last_tried_at ? iso(row.last_tried_at) : null,
        lastProblem: row.last_problem,
      };
    },

    /** Where to read the rules from, for the sync alone. */
    async source(orgId: string): Promise<Source | null> {
      const { rows } = await db.query<ConnectionRow>(
        "SELECT repo_full_name, branch, installation_id FROM rules_connections WHERE org_id = $1",
        [orgId],
      );
      return rows[0] ? toSource(rows[0]) : null;
    },

    /** Sets the organisation's one rules repo. Versions already loaded stay as they are. */
    async connect(orgId: string, source: Source, commit: string, byId: string): Promise<void> {
      await db.transaction(async (tx) => {
        await tx.query(
          `INSERT INTO rules_connections
             (org_id, repo_full_name, branch, installation_id, connected_by)
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (org_id) DO UPDATE
             SET repo_full_name = EXCLUDED.repo_full_name, branch = EXCLUDED.branch,
                 installation_id = EXCLUDED.installation_id, connected_by = EXCLUDED.connected_by,
                 connected_at = now(), last_synced_at = NULL,
                 last_tried_at = NULL, last_problem = NULL`,
          [orgId, source.repo, source.branch, source.installationId, byId],
        );
        await audit(tx, byId, orgId, "rules.connect", {
          repo: source.repo,
          branch: source.branch,
          commit,
          access: accessOf(source),
        });
      });
    },

    /**
     * Stops reading the repo. Versions already loaded stay, and so does the one in use. The GitHub
     * App stays too, so connecting again needs nothing new on GitHub.
     */
    async disconnect(orgId: string, byId: string): Promise<void> {
      await db.transaction(async (tx) => {
        const source = await lock(tx, orgId);
        if (!source) throw new RulesRefused("not-connected", "Nothing is connected.");
        await tx.query("DELETE FROM rules_connections WHERE org_id = $1", [orgId]);
        await audit(tx, byId, orgId, "rules.disconnect", { repo: source.repo });
      });
    },

    /** Whose GitHub account the organisation's app is in, or null before there is one. */
    async gitHubAccount(orgId: string): Promise<string | null> {
      const { rows } = await db.query<{ owner: string }>(
        "SELECT owner FROM github_apps WHERE org_id = $1",
        [orgId],
      );
      return rows[0]?.owner ?? null;
    },

    /** Notes that the repo was checked and had nothing new. */
    async checked(orgId: string): Promise<void> {
      await db.query(SYNCED, [orgId]);
    },

    /** Notes a sync that didn't work. What was loaded before stays in use. */
    async failed(orgId: string, problem: string): Promise<void> {
      await db.query(
        "UPDATE rules_connections SET last_tried_at = now(), last_problem = $2 WHERE org_id = $1",
        [orgId, problem],
      );
    },

    /** Saves what was loaded as the next version. `after` is the newest version before the load. */
    async save(
      orgId: string,
      source: Source,
      commit: string,
      after: number,
      loaded: LoadedRules & { list?: LoadedSystems; pages?: LibraryPage[] },
      byId: string,
    ): Promise<number> {
      return db.transaction(async (tx) => {
        const now = await lock(tx, orgId);
        const newest = (await latest(tx, orgId))?.number ?? 0;
        if (now?.repo !== source.repo || now.branch !== source.branch || newest !== after) {
          throw new RulesRefused(
            "changed-meanwhile",
            "Someone else changed or synced the rules at the same time. Look at the list, then load them again if you need to.",
          );
        }
        const number = newest + 1;
        const status: RulesStatus = loaded.problems.length ? "broken" : "draft";
        await tx.query(
          `INSERT INTO rules_versions
             (org_id, number, repo_full_name, branch, commit_sha, status, rules, problems, loaded_by,
              systems, system_problems, pages)
           VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9, $10::jsonb, $11::jsonb, $12::jsonb)`,
          [
            orgId,
            number,
            source.repo,
            source.branch,
            commit,
            status,
            JSON.stringify(loaded.rules),
            JSON.stringify(loaded.problems),
            byId,
            // The list says what an organisation runs and where it's weak, so its words are sealed.
            loaded.list ? secretJson(loaded.list.systems) : null,
            secretJson(loaded.list?.problems ?? []),
            loaded.pages ? secretJson(loaded.pages) : null,
          ],
        );
        await tx.query(SYNCED, [orgId]);
        // The log holds ids and counts, never a rule's text.
        await audit(tx, byId, orgId, "rules.load", {
          version: number,
          repo: source.repo,
          commit,
          status,
          rules: loaded.rules.length,
          problems: loaded.problems.length,
          ...(loaded.list?.systems.length && { systems: loaded.list.systems.length }),
        });
        return number;
      });
    },

    /** Every version, newest first. */
    async versions(orgId: string): Promise<RulesVersionSummary[]> {
      const { rows } = await db.query<VersionRow>(
        `${SELECT_VERSION} WHERE v.org_id = $1 ORDER BY v.number DESC`,
        [orgId],
      );
      return rows.map(toSummary);
    },

    /** Puts a version in use, and retires the one before it. */
    async publish(orgId: string, number: number, byId: string): Promise<void> {
      await db.transaction(async (tx) => {
        await lock(tx, orgId);
        const { rows } = await tx.query<{ number: number; status: RulesStatus }>(
          `SELECT number, status FROM rules_versions
            WHERE org_id = $1 AND (number = $2 OR status = 'published')`,
          [orgId, number],
        );
        const chosen = rows.find((row) => row.number === number);
        const inUse = rows.find((row) => row.status === "published");
        const name = `Version ${String(number)}`;
        if (!chosen) throw new RulesRefused("no-version", `There's no version ${String(number)}.`);
        if (chosen.status === "broken") {
          throw new RulesRefused(
            "broken",
            `${name} has problems, so it can't be published. Fix the files, then load them again.`,
          );
        }
        if (chosen.status !== "draft") {
          throw new RulesRefused(
            "not-a-draft",
            chosen.status === "published"
              ? `${name} is already in use.`
              : `${name} was already used and replaced. To go back to it, load those files again.`,
          );
        }
        if (inUse && inUse.number > number) {
          throw new RulesRefused(
            "too-old",
            `${name} is older than version ${String(inUse.number)}, which is in use.`,
          );
        }
        await tx.query(
          "UPDATE rules_versions SET status = 'superseded' WHERE org_id = $1 AND status = 'published'",
          [orgId],
        );
        await tx.query(
          `UPDATE rules_versions SET status = 'published', published_by = $3, published_at = now()
            WHERE org_id = $1 AND number = $2`,
          [orgId, number, byId],
        );
        await audit(tx, byId, orgId, "rules.publish", {
          version: number,
          replaces: inUse?.number ?? null,
        });
      });
    },

    /**
     * The published rules, which are the only ones a review may use, or null when there are none.
     * A review takes them once at its start and keeps `version` in its record. A later publish
     * doesn't change a review that's under way.
     */
    async inUse(orgId: string): Promise<RulesInUse | null> {
      const { rows } = await db.query<VersionRow>(
        `${SELECT_VERSION} WHERE v.org_id = $1 AND v.status = 'published'`,
        [orgId],
      );
      if (!rows[0]) return null;
      const found = await withRules(orgId, toSummary(rows[0]));
      return {
        version: {
          source: found.repo,
          version: found.number,
          commit: found.commit,
          loadedAt: found.loadedAt,
        },
        rules: found.rules,
      };
    },

    /** Whether there are published rules, without reading them. Once there are, there always are. */
    async published(orgId: string): Promise<boolean> {
      const { rows } = await db.query(
        "SELECT 1 FROM rules_versions WHERE org_id = $1 AND status = 'published' LIMIT 1",
        [orgId],
      );
      return rows.length > 0;
    },

    /** What this version changes in the rules in use, or null when there's no such version. */
    async changes(orgId: string, to: number): Promise<RulesChanges | null> {
      const [after, inUse] = await Promise.all([version(orgId, to), this.inUse(orgId)]);
      if (!after) return null;
      if (after.status === "broken") {
        throw new RulesRefused(
          "broken",
          `Version ${String(to)} has problems, so it can't be compared.`,
        );
      }
      const before = inUse?.rules ?? [];
      const diff = diffRules(before, after.rules);
      const pick = (from: Rule[], ids: string[]) => from.filter((rule) => ids.includes(rule.id));
      const old = new Map(before.map((rule) => [rule.id, rule]));
      return {
        from: inUse?.version.version ?? null,
        to,
        added: pick(after.rules, diff.added),
        changed: pick(after.rules, diff.changed).flatMap((rule) => {
          const was = old.get(rule.id);
          return was ? [{ before: was, after: rule }] : [];
        }),
        removed: pick(before, diff.removed),
      };
    },

    /** The rule ids that differ between two versions, or null when either isn't there. */
    async diff(orgId: string, from: number, to: number): Promise<RulesDiff | null> {
      const [before, after] = await Promise.all([version(orgId, from), version(orgId, to)]);
      if (!before || !after) return null;
      const broken = [before, after].find((each) => each.status === "broken");
      if (broken) {
        // A file that couldn't be read would look like a removed rule.
        throw new RulesRefused(
          "broken",
          `Version ${String(broken.number)} has problems, so it can't be compared.`,
        );
      }
      return diffRules(before.rules, after.rules);
    },
  };
}

export type RulesData = ReturnType<typeof rules>;

export interface RulesDeps {
  rules: RulesData;
  /** The organisation's GitHub App, which reads their repo. */
  github: GitHubFor;
  /** Sets that app up. Left out where nobody does, such as in a test. */
  connectGitHub?: ConnectGitHub;
  /** Where people open a repo in a browser. Default: GitHub itself. */
  webUrl?: string;
}

/** Turns GitHub's answer into one for the person. */
export async function reading<T>(source: { repo: string; branch: string }, work: () => Promise<T>) {
  try {
    return await work();
  } catch (error) {
    const { repo, branch } = source;
    if (error instanceof NotInstalled) {
      throw new RulesRefused(
        "no-access",
        `arch-desk can't open ${repo}. Press Connect GitHub, and pick that repo there.`,
      );
    }
    if (error instanceof NoSuchRef) {
      throw new RulesRefused("no-branch", `${repo} has no branch called ${branch}.`);
    }
    if (error instanceof TooManyCalls) {
      throw new RulesRefused("try-later", "GitHub isn't taking more calls for now. Try later.");
    }
    if (connectionDropped(error)) {
      throw new RulesRefused("try-later", "The connection to GitHub dropped. Try again.");
    }
    throw error;
  }
}

async function open(deps: RulesDeps, orgId: string, source: Source): Promise<RulesSource> {
  const github = await deps.github(orgId);
  // One connected before there was an app has no installation.
  if (!github || source.installationId === null) throw new NotInstalled("GitHub isn't connected.");
  return github.rules(source.repo, source.branch, source.installationId);
}

/**
 * Connects an organisation's rules repo, after checking it can be read. Their GitHub App has to be
 * installed on it, even when the repo is public. Nothing loads yet.
 */
export async function connectRules(
  deps: RulesDeps,
  input: { orgId: string; repo: string; branch: string; byId: string },
): Promise<void> {
  await reading(input, async () => {
    const github = await deps.github(input.orgId);
    const source = {
      repo: input.repo,
      branch: input.branch,
      installationId: github && (await github.installation(input.repo)),
    };
    const { commit } = await open(deps, input.orgId, source);
    await deps.rules.connect(input.orgId, source, commit, input.byId);
  });
}

/** Reads what's there, and saves it as the next version when it's new. */
async function load(
  deps: RulesDeps,
  input: { orgId: string; byId: string },
  source: Source,
  last: RulesVersionSummary | null,
  { commit, reader }: RulesSource,
): Promise<{ number: number; isNew: boolean }> {
  const same = last?.commit === commit && last.repo === source.repo;
  const nothingNew = async (number: number) => {
    await deps.rules.checked(input.orgId);
    return { number, isNew: false };
  };
  const listed = same && last.systemCount !== null;
  const paged = same && (await deps.rules.pages(input.orgId, last.number)) !== null;
  if (listed && paged) return nothingNew(last.number);
  const [list, { pages }] = await Promise.all([loadSystemsFrom(reader), loadPagesFrom(reader)]);
  // Loaded before arch-desk read the list or the pages. With one in the repo, it's worth a new version.
  const newList = !listed && (list.systems.length > 0 || list.problems.length > 0);
  if (same && !newList && (paged || !pages.length)) return nothingNew(last.number);
  const loaded = { ...(await loadRulesFrom(reader)), list, pages };
  const number = await deps.rules.save(
    input.orgId,
    source,
    commit,
    last?.number ?? 0,
    loaded,
    input.byId,
  );
  return { number, isNew: true };
}

/**
 * Loads standards someone uploaded as the next version. An upload is the whole set: it takes the
 * place of the one before, wherever that came from.
 */
export async function uploadRules(
  deps: RulesDeps,
  input: { orgId: string; byId: string; files: readonly Sent[] },
): Promise<{ number: number; isNew: boolean }> {
  const { commit, reader } = uploadedRules(input.files);
  const last = await deps.rules.latest(input.orgId);
  const now = await deps.rules.source(input.orgId);
  if (now?.repo !== UPLOADED) await deps.rules.connect(input.orgId, UPLOAD, commit, input.byId);
  return load(deps, input, UPLOAD, last, { commit, reader });
}

/**
 * Loads the branch's newest commit as the next version. If that's the commit already loaded last,
 * there's no new version. Files with problems are saved too, as a broken version that lists them.
 */
export async function syncRules(
  deps: RulesDeps,
  input: { orgId: string; byId: string },
): Promise<{ number: number; isNew: boolean }> {
  const source = await deps.rules.source(input.orgId);
  if (!source) throw new RulesRefused("not-connected", "Connect a rules repo first.");
  if (source.repo === UPLOADED) {
    throw new RulesRefused("not-connected", "These were uploaded. Upload the files again instead.");
  }
  const work = reading(source, async () => {
    // The newest version before the read, so a load that gets in first isn't written over.
    const last = await deps.rules.latest(input.orgId);
    return load(deps, input, source, last, await open(deps, input.orgId, source));
  });
  try {
    return await work;
  } catch (error) {
    // Someone else's sync got in first, which isn't a failure to read the repo.
    if (!(error instanceof RulesRefused && error.reason === "changed-meanwhile")) {
      const says = error instanceof RulesRefused ? error.message : "The repo couldn't be read.";
      await deps.rules.failed(input.orgId, says);
    }
    throw error;
  }
}

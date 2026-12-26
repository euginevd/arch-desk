import { cpSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { type Agent, compareVersions, loadKept, loadTeam, resolveAgent, VERSIONS } from "./load.ts";

// Releasing an agent, and the check that nobody changed one without releasing it.
//
// Each released version, the current one too, is kept in the agent's versions/ folder. The lock
// file beside the agents has the hash of each. So a change to a released version always shows,
// and there's always an untouched copy to go back to.

const LOCK = "agents.lock.json";

type Lock = Record<string, Record<string, string>>;

const readLock = (folder: string): Lock =>
  existsSync(join(folder, LOCK))
    ? (JSON.parse(readFileSync(join(folder, LOCK), "utf8")) as Lock)
    : {};

/** What was changed in a team's agents without a new version. An empty list means nothing was. */
export function checkReleases(folder: string): string[] {
  const team = loadTeam(folder);
  const lock = readLock(folder);
  const problems: string[] = [];
  for (const [name, { current, versions }] of team.agents) {
    const locked = lock[name] ?? {};
    const was = locked[current.version];
    if (!was) {
      problems.push(`${current.ref} isn't released. Run npm run agent:release.`);
    } else if (was !== current.hash) {
      problems.push(
        `${name} changed but its version is still ${current.version}. Run npm run agent:release.`,
      );
    }
    for (const version of new Set([...Object.keys(locked), ...versions.map((v) => v.version)])) {
      if (version === current.version && !was) continue;
      const kept = keptVersion(folder, name, version);
      if (!kept) problems.push(`${name}@${version} was released, but its copy is gone.`);
      else if (kept.hash !== locked[version]) {
        problems.push(`${name}/${VERSIONS}/${version} isn't what was released. Put it back.`);
      }
    }
  }
  for (const name of Object.keys(lock)) {
    if (!team.agents.has(name)) problems.push(`${name} was released, but its folder is gone.`);
  }
  return problems;
}

/** The kept copy of a version. For the current one, loadTeam gives the folder's root instead. */
function keptVersion(folder: string, name: string, version: string): Agent | null {
  const at = join(folder, name, VERSIONS, version);
  return existsSync(at) ? loadKept(at, name) : null;
}

export type Level = "first" | "major" | "minor" | "patch";

/** The least a change has to be (docs/architecture.md 3.1). Wording is the person's call. */
function atLeast(before: Agent, now: Agent): { level: Level; why: string } {
  const added = (key: "tools" | "reads") => now[key].filter((each) => !before[key].includes(each));
  if (added("tools").length) return { level: "major", why: "it has a new tool" };
  if (added("reads").length) return { level: "major", why: "it reads more" };
  if (now.model !== before.model) return { level: "major", why: "it has a new model" };
  for (const [name, job] of Object.entries(now.jobs)) {
    const was = before.jobs[name];
    if (was && job.reads.some((each) => !was.reads.includes(each))) {
      return { level: "major", why: `its ${name} job reads more` };
    }
    if (was && job.tools?.some((each) => !was.tools?.includes(each))) {
      return { level: "major", why: `its ${name} job has a new tool` };
    }
  }
  if (JSON.stringify(now.limits) !== JSON.stringify(before.limits)) {
    return { level: "minor", why: "its limits changed" };
  }
  // A new job adds to what it does and leaves its main work alone, so it's never only wording.
  const shape = (agent: Agent) =>
    JSON.stringify(Object.entries(agent.jobs).map(([name, { limits }]) => [name, limits]));
  if (shape(now) !== shape(before)) return { level: "minor", why: "its jobs changed" };
  return { level: "patch", why: "" };
}

/**
 * Releases the changes made to an agent's files as a new version, and keeps a copy. "first"
 * releases a new agent at the version it has. Returns the released agent.
 */
export function releaseAgent(opts: {
  folder: string;
  name: string;
  level: Level;
  why?: string;
  /** Today, as 2026-12-23. */
  date: string;
}): Agent {
  const { folder, name, level } = opts;
  const lock = readLock(folder);
  const now = resolveAgent(loadTeam(folder), name);
  const at = join(folder, name);
  const locked = lock[name];
  let version = now.version;

  if (level === "first") {
    if (locked) throw new Error(`${name} is released already. Use major, minor or patch.`);
  } else {
    const why = (opts.why ?? "").replace(/\s+/g, " ").trim();
    if (!why || why.startsWith("#")) throw new Error("Say what changed and why, in quotes.");
    const before = locked?.[now.version] ? keptVersion(folder, name, now.version) : null;
    if (!before) throw new Error(`${now.ref} was never released. Use first.`);
    if (before.hash === now.hash) throw new Error(`Nothing changed since ${now.ref}.`);
    const least = atLeast(before, now);
    const order: Level[] = ["patch", "minor", "major"];
    if (order.indexOf(level) < order.indexOf(least.level)) {
      throw new Error(`This needs a ${least.level} version: ${least.why}.`);
    }
    const [major = 0, minor = 0, patch = 0] = now.version.split(".").map(Number);
    version = {
      major: `${String(major + 1)}.0.0`,
      minor: `${String(major)}.${String(minor + 1)}.0`,
      patch: `${String(major)}.${String(minor)}.${String(patch + 1)}`,
    }[level];
    if (Object.keys(locked ?? {}).some((each) => compareVersions(each, version) <= 0)) {
      throw new Error(`${name} already has a version ${version} or later.`);
    }

    const edit = (file: string, change: (text: string) => string) => {
      writeFileSync(join(at, file), change(readFileSync(join(at, file), "utf8")));
    };
    edit("agent.yaml", (text) => text.replace(/^version:.*$/m, `version: ${version}`));
    // A function, so a "$" in the reason stays a "$".
    edit("CHANGELOG.md", (text) =>
      text.replace(/^## /m, () => `## ${version} (${opts.date})\n\n${why}\n\n## `),
    );
  }

  const released = resolveAgent(loadTeam(folder), name);
  if (released.version !== version) {
    throw new Error(`${name}/agent.yaml: Put the version on its own line, as "version: 1.2.0".`);
  }
  const copy = join(at, VERSIONS, version);
  for (const part of ["PERSONA.md", "agent.yaml", "CHANGELOG.md", "skills"]) {
    if (existsSync(join(at, part))) {
      cpSync(join(at, part), join(copy, part), { recursive: true });
    }
  }
  lock[name] = { ...locked, [version]: released.hash };
  writeFileSync(join(folder, LOCK), `${JSON.stringify(lock, null, 2)}\n`);
  return released;
}

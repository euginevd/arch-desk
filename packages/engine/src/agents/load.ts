import { createHash } from "node:crypto";
import { closeSync, constants, lstatSync, openSync, readdirSync, readFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { parse } from "yaml";
import { z } from "zod";

// Agents from their own folders (docs/architecture.md 3). An agent's words, tools and limits all
// live in its folder, so it can be upgraded, or put back, with no change to the app's code.
// A team is read once, when the app starts. If any agent in it is wrong, it doesn't load.

/** The versions an agent can go back to, inside its folder. Each has the same files. */
export const VERSIONS = "versions";

const MAX_FILE = 64 * 1024;
const MAX_SKILLS = 20;

export const SEMVER = /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)$/;
const SLUG = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;

const whole = z.number().int().positive();
const Reads = z.array(z.string().regex(SLUG, "Use a name like security-rules.")).max(50);
const Limits = z.strictObject({
  /** Times the model may be called. */
  steps: whole.max(200),
  /** Tokens the model may write in one step. */
  outputTokens: whole.max(128_000),
  /** Tokens in and out, across the whole run. */
  totalTokens: whole.max(10_000_000),
  minutes: z.number().positive().max(120),
});
const Tools = z
  .array(
    z.string().regex(/^(?!submit$)[a-z][a-z0-9_]{0,63}$/, "Use a name like read_file, not submit."),
  )
  .max(50);
const Settings = z.strictObject({
  name: z.string().regex(SLUG, "Use small letters, numbers and dashes, like security-architect."),
  version: z.string().regex(SEMVER, "Give three numbers, like 1.2.0."),
  model: z.string().min(1).max(200),
  /** How hard the model thinks before it answers. Left out, it's the model's own default. */
  thinking: z.enum(["low", "medium", "high"]).optional(),
  // The engine adds submit itself, for the answer.
  tools: Tools,
  reads: Reads,
  limits: Limits,
  /**
   * What else it can be asked to do, apart from its main work. Each job has its own parts to read,
   * its own limits and at least one skill that names it. It has no tools, unless it names some of the
   * agent's own.
   */
  jobs: z
    .record(
      z.string().regex(SLUG, "Use a name like threat-model."),
      z.strictObject({ tools: Tools.optional(), reads: Reads, limits: Limits }),
    )
    .optional(),
});
const SkillTop = z.strictObject({
  name: z.string().regex(SLUG, "Use small letters, numbers and dashes."),
  description: z.string().trim().min(1, "Say when to use the skill.").max(1000),
  /** The job it's for. Left out, it's part of the agent's main work. */
  job: z.string().optional(),
});

export type AgentLimits = z.infer<typeof Limits>;

/** One of an agent's other jobs, with its skills as the prompt has them. */
export interface AgentJob {
  /** The agent's own tools that this job may use. Left out, it has none. */
  tools?: string[];
  reads: string[];
  limits: AgentLimits;
  prompt: string;
}

export interface Agent extends Omit<z.infer<typeof Settings>, "jobs"> {
  /** The name and version a review records, such as security-architect@1.2.0. */
  ref: string;
  /** The system prompt for its main work: the persona, then each skill that isn't for a job. */
  system: string;
  skills: { name: string; description: string }[];
  /** Its other jobs, by name. None of their words are in `system`. */
  jobs: Record<string, AgentJob>;
  /** The job it's set to, by `forJob`. Left out, it's doing its main work. */
  job?: string;
  /** Newest first. The first entry is for this version. */
  changelog: { version: string; date: string; note: string }[];
  /** SHA-256 of every file the agent is made of. */
  hash: string;
  /**
   * SHA-256 of what its main work runs on: the prompt, the model, the tools, the reads and the
   * limits. Two versions with the same one do that work the same way, so a score of either counts
   * for both.
   */
  mainHash: string;
}

export interface Team {
  /** The folder it was loaded from. */
  folder: string;
  /** Every version of each agent, newest first, and which one is current. */
  agents: Map<string, { current: Agent; versions: Agent[] }>;
}

/** An agent's files are wrong. Has every problem, so they can be fixed in one go. */
export class AgentFilesError extends Error {
  readonly problems: string[];
  constructor(problems: string[]) {
    super(`An agent can't be loaded:\n- ${problems.join("\n- ")}`);
    this.name = "AgentFilesError";
    this.problems = problems;
  }
}

/** Newest first. */
export function compareVersions(a: string, b: string): number {
  const [left, right] = [a, b].map((version) => version.split(".").map(Number));
  for (const at of [0, 1, 2]) {
    const gap = (right?.[at] ?? 0) - (left?.[at] ?? 0);
    if (gap) return gap;
  }
  return 0;
}

type Say = (problem: string) => void;

/** What's in a folder. Links are refused, so nothing outside it can become part of an agent. */
function list(folder: string, where: string, say: Say): { name: string; dir: boolean }[] {
  return readdirSync(folder, { withFileTypes: true })
    .filter((entry) => !entry.name.startsWith("."))
    .sort((a, b) => (a.name < b.name ? -1 : 1))
    .flatMap((entry): { name: string; dir: boolean }[] => {
      if (entry.isDirectory()) return [{ name: entry.name, dir: true }];
      if (entry.isFile()) return [{ name: entry.name, dir: false }];
      say(`${where}/${entry.name}: This is a link. Put the real file here.`);
      return [];
    });
}

function readText(path: string, where: string, say: Say): string {
  // O_NOFOLLOW: checked again as it's opened, in case the file was swapped for a link.
  const file = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const bytes = readFileSync(file);
    if (bytes.length > MAX_FILE) {
      say(`${where}: It's too big. The most is ${String(MAX_FILE / 1024)} KB.`);
      return "";
    }
    const text = bytes.toString("utf8").replace(/^\uFEFF/, "");
    if (/[\0\uFFFD]/.test(text)) say(`${where}: This isn't plain UTF-8 text.`);
    // Line endings don't count: a checkout on Windows is still the same version.
    return text.replace(/\r\n/g, "\n");
  } finally {
    closeSync(file);
  }
}

/** Whether a setting isn't there at all, rather than wrong. */
function missing(value: unknown, path: PropertyKey[]): boolean {
  let at = value;
  for (const key of path) at = (at as Record<PropertyKey, unknown> | null)?.[key];
  return at === undefined;
}

/** Reads YAML and checks its shape. Null when something is wrong. */
function settings<T>(text: string, schema: z.ZodType<T>, where: string, say: Say): T | null {
  let value: unknown;
  try {
    // The core schema makes only plain values. Aliases are off: a few lines could grow to gigabytes.
    value = parse(text, { schema: "core", maxAliasCount: 0, prettyErrors: false });
  } catch (error) {
    say(`${where}: It can't be read as YAML. ${(error as Error).message}`);
    return null;
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    say(`${where}: Give settings, one "name: value" on each line.`);
    return null;
  }
  const checked = schema.safeParse(value);
  if (checked.success) return checked.data;
  for (const issue of checked.error.issues) {
    const at = issue.path.join(".");
    if (issue.code === "unrecognized_keys") {
      say(`${where}: It has a setting that isn't known: ${issue.keys.join(", ")}.`);
    } else if (at && missing(value, issue.path)) {
      say(`${where}: The ${at} is missing.`);
    } else {
      say(`${where}: The ${at} is wrong. ${issue.message}`);
    }
  }
  return null;
}

function parseChangelog(text: string, version: string | null, where: string, say: Say) {
  const entries: Agent["changelog"] = [];
  const parts = text.split(/^## /m).slice(1);
  for (const part of parts) {
    const [heading = "", ...rest] = part.split("\n");
    const found = /^(\d+\.\d+\.\d+) \((\d{4}-\d{2}-\d{2})\)\s*$/.exec(heading);
    const note = rest.join("\n").trim();
    if (!found?.[1] || !found[2]) {
      say(`${where}: "## ${heading}" isn't a version and a date, like "## 1.2.0 (2026-12-23)".`);
    } else {
      if (!note) say(`${where}: ${found[1]} doesn't say what changed and why.`);
      entries.push({ version: found[1], date: found[2], note });
    }
  }
  if (version && !entries.some((entry) => entry.version === version)) {
    say(`${where}: There's no entry for ${version}. Say what changed and why.`);
  } else if (version && entries[0]?.version !== version) {
    say(`${where}: The first entry must be for ${version}. Newest goes first.`);
  }
  if (
    entries.some((e, i) => i > 0 && compareVersions(entries[i - 1]?.version ?? "", e.version) >= 0)
  )
    say(`${where}: The versions are out of order. Newest goes first, and each one once.`);
  return entries;
}

/** Reads one version of one agent. `where` is how messages name the folder. */
function readAgent(folder: string, name: string, where: string, say: Say): Agent | null {
  const problems: string[] = [];
  const note: Say = (problem) => {
    problems.push(problem);
    say(problem);
  };
  const files: [path: string, text: string][] = [];
  const take = (path: string) => {
    const text = readText(join(folder, path), `${where}/${path}`, note);
    files.push([path, text]);
    return text;
  };

  const entries = list(folder, where, note);
  const has = (file: string) => entries.some((entry) => entry.name === file && !entry.dir);
  for (const entry of entries) {
    const known = entry.dir
      ? ["skills", VERSIONS].includes(entry.name)
      : ["PERSONA.md", "agent.yaml", "CHANGELOG.md"].includes(entry.name);
    if (!known) note(`${where}/${entry.name}: This isn't part of an agent. Take it out.`);
  }
  const need = (file: string, why: string) => {
    if (has(file)) return take(file);
    note(`${where}: ${file} is missing. ${why}`);
    return null;
  };

  const persona = need("PERSONA.md", "It says who the agent is and what it must never do.");
  if (persona?.trim() === "") note(`${where}/PERSONA.md: It's empty.`);
  const yaml = need("agent.yaml", "It has the version, model, tools and limits.");
  const config = yaml === null ? null : settings(yaml, Settings, `${where}/agent.yaml`, note);
  if (config && config.name !== name) {
    note(`${where}/agent.yaml: The name is ${config.name}, but the folder is ${name}.`);
  }
  for (const key of ["tools", "reads"] as const) {
    if (config && new Set(config[key]).size !== config[key].length) {
      note(`${where}/agent.yaml: The ${key} name the same thing twice.`);
    }
  }
  const log = need("CHANGELOG.md", "It says what changed in each version, and why.");
  const changelog =
    log === null ? [] : parseChangelog(log, config?.version ?? null, `${where}/CHANGELOG.md`, note);

  const skills: (z.infer<typeof SkillTop> & { body: string })[] = [];
  if (entries.some((entry) => entry.dir && entry.name === "skills")) {
    const found = list(join(folder, "skills"), `${where}/skills`, note);
    if (found.length > MAX_SKILLS) note(`${where}/skills: The most is ${String(MAX_SKILLS)}.`);
    for (const { name: skill, dir } of found.slice(0, MAX_SKILLS)) {
      const at = `${where}/skills/${skill}`;
      const inside = dir ? list(join(folder, "skills", skill), at, note) : [];
      if (inside.length !== 1 || inside[0]?.name !== "SKILL.md" || inside[0].dir) {
        note(`${at}: Give each skill its own folder, with a SKILL.md and nothing else.`);
        continue;
      }
      const text = take(`skills/${skill}/SKILL.md`);
      const parts = /^---\n([\s\S]*?)\n---(?:\n([\s\S]*))?$/.exec(text);
      if (!parts) {
        note(`${at}/SKILL.md: Start with a name and a description, between two lines of ---.`);
        continue;
      }
      const top = settings(parts[1] ?? "", SkillTop, `${at}/SKILL.md`, note);
      const body = (parts[2] ?? "").trim();
      if (top && top.name !== skill)
        note(`${at}/SKILL.md: The name is ${top.name}, but the folder is ${skill}.`);
      if (!body) note(`${at}/SKILL.md: There's no skill under the top part.`);
      if (top) skills.push({ ...top, body });
    }
  }
  for (const { name: skill, job } of skills) {
    if (config && job !== undefined && !Object.hasOwn(config.jobs ?? {}, job)) {
      note(`${where}/skills/${skill}/SKILL.md: agent.yaml has no job called ${job}.`);
    }
  }
  for (const [job, { tools = [] }] of Object.entries(config?.jobs ?? {})) {
    for (const tool of tools) {
      if (!config?.tools.includes(tool)) {
        note(
          `${where}/agent.yaml: The job ${job} uses ${tool}, which isn't one of the agent's tools.`,
        );
      }
    }
    if (!skills.some((skill) => skill.job === job)) {
      note(`${where}/agent.yaml: The job ${job} has no skill. Name it in one, as "job: ${job}".`);
    }
  }

  if (problems.length || !config || persona === null) return null;
  const { jobs = {}, ...main } = config;
  /** The skills of one job, or of the main work. */
  const words = (job?: string) =>
    skills
      .filter((skill) => skill.job === job)
      .map((skill) => `# Skill: ${skill.name}\n\n${skill.description}\n\n${skill.body}`);
  const system = [persona.trim(), ...words()].join("\n\n");
  const { model, thinking = null, tools, reads, limits } = main;
  const sha256 = (value: unknown) =>
    createHash("sha256").update(JSON.stringify(value)).digest("hex");
  return {
    ...main,
    ref: `${config.name}@${config.version}`,
    system,
    skills: skills.map(({ name, description }) => ({ name, description })),
    jobs: Object.fromEntries(
      Object.entries(jobs).map(([job, own]) => [job, { ...own, prompt: words(job).join("\n\n") }]),
    ),
    changelog,
    hash: sha256(files),
    mainHash: sha256([
      system,
      model,
      thinking,
      tools,
      reads,
      [limits.steps, limits.outputTokens, limits.totalTokens, limits.minutes],
    ]),
  };
}

/** Loads one agent from its folder: the current version. Throws AgentFilesError. */
export function loadAgent(folder: string): Agent {
  const at = resolve(folder);
  const name = basename(at);
  const problems: string[] = [];
  const found = lstatSync(at, { throwIfNoEntry: false });
  const agent = found?.isDirectory()
    ? readAgent(at, name, name, (problem) => problems.push(problem))
    : null;
  if (!found?.isDirectory()) problems.push(`${name}: There's no folder here.`);
  if (!agent) throw new AgentFilesError(problems);
  return agent;
}

/** Loads one kept version, from its folder in versions/. Throws AgentFilesError. */
export function loadKept(folder: string, name: string): Agent {
  const problems: string[] = [];
  const agent = readAgent(folder, name, `${name}/${VERSIONS}/${basename(folder)}`, (problem) =>
    problems.push(problem),
  );
  if (!agent) throw new AgentFilesError(problems);
  return agent;
}

/**
 * Loads every agent in a team's folder, with every version it can go back to. A folder is an
 * agent's when it has a PERSONA.md or an agent.yaml, so a team can keep its code beside them.
 */
export function loadTeam(folder: string): Team {
  const root = resolve(folder);
  const problems: string[] = [];
  const say: Say = (problem) => problems.push(problem);
  const agents: Team["agents"] = new Map();
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    const { name } = entry;
    if (name.startsWith(".") || name === "node_modules") continue;
    if (entry.isSymbolicLink()) say(`${name}: This is a link. Put the real folder here.`);
    if (!entry.isDirectory()) continue;
    const at = join(root, name);
    if (!readdirSync(at).some((file) => file === "PERSONA.md" || file === "agent.yaml")) continue;

    const current = readAgent(at, name, name, say);
    const versions: Agent[] = [];
    if (lstatSync(join(at, VERSIONS), { throwIfNoEntry: false })?.isDirectory()) {
      for (const each of list(join(at, VERSIONS), `${name}/${VERSIONS}`, say)) {
        const where = `${name}/${VERSIONS}/${each.name}`;
        if (!each.dir || !SEMVER.test(each.name)) {
          say(`${where}: Only a folder for each version goes here, like 1.2.0.`);
          continue;
        }
        const old = readAgent(join(at, VERSIONS, each.name), name, where, say);
        if (old && old.version !== each.name) {
          say(
            `${where}/agent.yaml: The version is ${old.version}, but the folder is ${each.name}.`,
          );
        } else if (old && old.version !== current?.version) {
          versions.push(old);
        }
      }
    }
    if (current) {
      versions.push(current);
      versions.sort((a, b) => compareVersions(a.version, b.version));
      agents.set(name, { current, versions });
    }
  }
  if (problems.length) throw new AgentFilesError(problems);
  return { folder: root, agents };
}

/** An agent set to one of its jobs. Throws when the version picked doesn't have it. */
export function mustForJob(agent: Agent, name: string): Agent {
  const set = forJob(agent, name);
  if (!set) throw new Error(`${agent.ref} has no ${name} job. Pick a newer version of it.`);
  return set;
}

/** One agent of a team, at the version an organisation picked, or the current one. */
export function resolveAgent(team: Team, name: string, version?: string): Agent {
  const found = team.agents.get(name);
  if (!found) throw new Error(`There's no agent called ${name}.`);
  if (version === undefined) return found.current;
  const agent = found.versions.find((each) => each.version === version);
  if (!agent) {
    throw new Error(
      `${name} has no version ${version}. It has ${found.versions.map((v) => v.version).join(", ")}.`,
    );
  }
  return agent;
}

/**
 * The agent set to one of its other jobs: the same persona and model, with that job's skills after
 * its own, and only what the job may read and use. Null when this version doesn't have the job.
 */
export function forJob(agent: Agent, name: string): Agent | null {
  const job = Object.hasOwn(agent.jobs, name) ? agent.jobs[name] : undefined;
  return job
    ? {
        ...agent,
        job: name,
        tools: job.tools ?? [],
        reads: job.reads,
        limits: job.limits,
        system: `${agent.system}\n\n${job.prompt}`,
      }
    : null;
}

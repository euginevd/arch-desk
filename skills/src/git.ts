import { execFile } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type LoadedRules, loadRulesFrom, type RulesReader } from "@arch-desk/engine";
import { Refused, type World } from "./say.ts";

// Rules from a Git repo, read with the person's own sign-in. arch-desk never sees or keeps a key.
// The repo is never checked out: its files are read straight from Git's store, so nothing in it
// can run, and a link in it is only a name.

const TIMEOUT_MS = 120_000;

/** Asks gh for the sign-in, for people who use it and never set git up with it. */
const WITH_GH = [
  "-c",
  "credential.https://github.com.helper=",
  "-c",
  "credential.https://github.com.helper=!gh auth git-credential",
];

function runGit(args: string[], cwd: string, world: World): Promise<string> {
  const env: NodeJS.ProcessEnv = {
    ...world.env,
    // Never stop to ask for a password, and never let an address start another program. A file
    // address can't be typed or saved. It's here for people whose own Git settings use a mirror.
    GIT_TERMINAL_PROMPT: "0",
    GIT_ALLOW_PROTOCOL: "https:ssh:file",
  };
  // Set when this runs inside a Git hook. They'd point git at the project instead.
  for (const name of ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_COMMON_DIR"]) {
    Reflect.deleteProperty(env, name);
  }
  return new Promise((resolve, reject) => {
    execFile(
      "git",
      args,
      { cwd, env, timeout: TIMEOUT_MS, maxBuffer: 20_000_000, encoding: "utf8" },
      (error, stdout, stderr) => {
        if (!error) {
          resolve(stdout);
          return;
        }
        if (error.code === "ENOENT") {
          reject(new Refused("Git isn't installed here. Install it, or connect a folder."));
          return;
        }
        const last = stderr.trim().split("\n").at(-1) ?? "";
        // A person's own settings can put a password in an address, so it's taken out.
        reject(new Error(last.replace(/\/\/[^/@\s]*@/g, "//").slice(0, 300) || "Git failed."));
      },
    );
  });
}

async function online(repo: string, args: string[], cwd: string, world: World): Promise<string> {
  try {
    return await runGit(args, cwd, world);
  } catch (error) {
    if (error instanceof Refused) throw error;
    if (/^https:\/\/github\.com\//i.test(repo)) {
      const again = await runGit([...WITH_GH, ...args], cwd, world).catch(() => null);
      if (again !== null) return again;
    }
    throw new Refused(
      `The rules repo can't be read: ${repo}\nGit said: ${(error as Error).message}\nCheck the address and the branch, and that you can open the repo with git or gh yourself. You can also connect a folder.`,
    );
  }
}

export interface RepoRules extends LoadedRules {
  branch: string;
  commit: string;
}

/** The newest rules on a branch, or on the repo's main one. */
export async function loadRulesRepo(
  repo: string,
  branch: string | undefined,
  world: World,
): Promise<RepoRules> {
  // Away from the project, so the project's own Git settings don't count.
  const folder = await mkdtemp(join(tmpdir(), "arch-desk-rules-"));
  const git = (args: string[]) => runGit(args, folder, world);
  try {
    let from = branch;
    if (!from) {
      const said = await online(repo, ["ls-remote", "--symref", "--", repo, "HEAD"], folder, world);
      from = /^ref: refs\/heads\/(\S+)\tHEAD$/m.exec(said)?.[1];
      if (!from) throw new Refused("The repo has no main branch. Name one with --branch.");
    }
    await git(["init", "--quiet", "--bare", "."]);
    const ref = `+refs/heads/${from}:refs/heads/rules`;
    const fetch = ["fetch", "--quiet", "--depth=1", "--no-tags", "--no-recurse-submodules"];
    await online(repo, [...fetch, "--", repo, ref], folder, world);
    const commit = (await git(["rev-parse", "refs/heads/rules"])).trim();
    return { ...(await loadRulesFrom(reader(git, commit))), branch: from, commit };
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

function reader(git: (args: string[]) => Promise<string>, commit: string): RulesReader {
  const files = new Map<string, string>();
  const tree = async (path: string) =>
    (await git(["ls-tree", "-l", "-z", commit, "--", path]))
      .split("\0")
      .filter(Boolean)
      .map((line) => {
        const [about = "", name = ""] = line.split(/\t(.*)/s);
        const [mode = "", kind = "", sha = "", size = ""] = about.split(/ +/);
        return { mode, kind, sha, size: Number(size) || 0, name };
      });
  return {
    async list(folder) {
      const [top] = await tree(folder);
      if (!top) return "missing";
      if (top.kind !== "tree") return "not-a-folder";
      return (await tree(`${folder}/`)).map(({ mode, kind, sha, size, name }) => {
        files.set(name, sha);
        const type =
          kind === "tree"
            ? ("folder" as const)
            : mode === "120000"
              ? ("link" as const)
              : kind === "blob"
                ? ("file" as const)
                : ("other" as const);
        return { name: name.slice(folder.length + 1), type, size };
      });
    },
    read(path) {
      const sha = files.get(path);
      if (!sha) throw new Error(`${path} isn't in the rules repo.`);
      return git(["cat-file", "blob", sha]);
    },
  };
}

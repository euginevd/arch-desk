import { cp, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { program } from "./program.ts";

// One Git repository for each build, on this server. It stands in for the one the landing zone would
// make. Only this code touches it: an agent hands back the text of a file, and never has a token, a
// shell or a path of its own.

export const TEMPLATE = fileURLToPath(new URL("../template/", import.meta.url));
export const MAIN = "main";
export const BUILD = "build";

/** Where each agent can write. Anything else in an answer is refused. */
export const CODE_PATH = /^src\/(?:[a-z0-9][a-z0-9-]{0,40}\/){0,2}[a-z0-9][a-z0-9-]{0,40}\.js$/;
export const TEST_PATH = /^test\/[a-z0-9][a-z0-9-]{0,40}\.test\.js$/;

const file = (path: RegExp, says: string) =>
  z.strictObject({ path: z.string().regex(path, says), text: z.string().min(1).max(40_000) });
export const CodeFile = file(CODE_PATH, "Use a path such as src/app.js or src/rooms/list.js.");
export const TestFile = file(TEST_PATH, "Use a path such as test/booking.test.js.");
export type AppFile = z.infer<typeof CodeFile>;

export interface Author {
  name: string;
  email: string;
}
/** Agents and the app itself. ".invalid" is never anyone's address. */
export const byAgent = (ref: string): Author => ({
  name: ref,
  email: `${ref.replace("@", "-")}@agents.invalid`,
});
export const FACTORY: Author = { name: "Software Factory", email: "factory@agents.invalid" };

const SHA = /^[0-9a-f]{40}$/;

export class Workspace {
  readonly folder: string;
  constructor(folder: string) {
    this.folder = folder;
  }

  async git(args: readonly string[], author: Author = FACTORY): Promise<string> {
    const ran = await program(
      "git",
      // No hook, and none of the computer's own settings.
      [
        "-c",
        "core.hooksPath=/dev/null",
        "-c",
        "core.autocrlf=false",
        "-c",
        "commit.gpgsign=false",
        ...args,
      ],
      {
        cwd: this.folder,
        env: {
          GIT_CONFIG_GLOBAL: "/dev/null",
          GIT_CONFIG_NOSYSTEM: "1",
          GIT_TERMINAL_PROMPT: "0",
          GIT_AUTHOR_NAME: author.name,
          GIT_AUTHOR_EMAIL: author.email,
          GIT_COMMITTER_NAME: FACTORY.name,
          GIT_COMMITTER_EMAIL: FACTORY.email,
        },
      },
    );
    if (ran.missing) throw new Error("Git isn't installed on this server.");
    if (ran.code !== 0) throw new Error(`Git: ${(ran.err || ran.out).trim().slice(0, 500)}`);
    return ran.out.trim();
  }

  /** Starts the repository again from the template, with the two documents the build works from. */
  async start(docs: { intent: string; spec: string }): Promise<string> {
    await rm(this.folder, { recursive: true, force: true });
    await mkdir(this.folder, { recursive: true });
    await cp(TEMPLATE, this.folder, { recursive: true });
    await writeFile(join(this.folder, "intent.md"), docs.intent);
    await writeFile(join(this.folder, "spec.md"), docs.spec);
    await this.git(["init", "--quiet", `--initial-branch=${MAIN}`]);
    await this.git(["add", "--all"]);
    await this.git(["commit", "--quiet", "-m", "Start from the template, the intent and the spec"]);
    await this.git(["branch", BUILD]);
    return this.head();
  }

  head = (ref = "HEAD") => this.git(["rev-parse", "--verify", `${ref}^{commit}`]);

  /** A clean copy of a branch, cut from another when it's new. Nothing left over stays behind. */
  async on(branch: string, from?: string): Promise<void> {
    await this.git(["reset", "--quiet", "--hard"]);
    await this.git(["clean", "-fdxq"]);
    await this.git(["checkout", "--quiet", ...(from ? ["-B", branch, from] : [branch])]);
  }

  /** Every file an agent may change, with what it says now. */
  async files(): Promise<AppFile[]> {
    const names = (await this.git(["ls-files", "src", "test"])).split("\n").filter(Boolean);
    return Promise.all(
      names
        .filter((name) => CODE_PATH.test(name) || TEST_PATH.test(name))
        .map(async (path) => ({ path, text: await readFile(join(this.folder, path), "utf8") })),
    );
  }

  /** Writes what one agent handed back, and commits it in that agent's name. Null: nothing changed. */
  async write(
    agent: string,
    files: readonly AppFile[],
    gone: readonly string[],
    message: string,
  ): Promise<string | null> {
    const own = (path: string) => CODE_PATH.test(path) || TEST_PATH.test(path);
    for (const path of [...files.map((each) => each.path), ...gone]) {
      if (!own(path)) throw new Error(`${path} isn't a file an agent can change.`);
    }
    for (const path of gone) await rm(join(this.folder, path), { force: true });
    for (const { path, text } of files) {
      await mkdir(dirname(join(this.folder, path)), { recursive: true });
      await writeFile(join(this.folder, path), text.endsWith("\n") ? text : `${text}\n`);
    }
    await this.git(["add", "--all", "src", "test"]);
    if (!(await this.git(["diff", "--cached", "--name-only"]))) return null;
    await this.git(["commit", "--quiet", "-m", message], byAgent(agent));
    return this.head();
  }

  diff = (from: string, to: string) => this.git(["diff", "--no-color", `${from}...${to}`]);

  /** Joins one exact commit to a branch. */
  async merge(
    into: string,
    commit: string,
    message: string,
    by: Author = FACTORY,
  ): Promise<string> {
    if (!SHA.test(commit)) throw new Error("That isn't a commit.");
    await this.on(into);
    await this.git(["merge", "--quiet", "--no-ff", "--no-edit", "-m", message, commit], by);
    return this.head();
  }

  /** Who wrote what, oldest first. */
  async history(ref: string): Promise<{ commit: string; by: string; what: string }[]> {
    const out = await this.git(["log", "--reverse", "--format=%H%x1f%an%x1f%s", ref]);
    return out.split("\n").map((line) => {
      const [commit = "", by = "", what = ""] = line.split("\x1f");
      return { commit, by, what };
    });
  }

  async tests(): Promise<string[]> {
    const names = await readdir(join(this.folder, "test")).catch(() => []);
    return names
      .map((name) => `test/${name}`)
      .filter((name) => TEST_PATH.test(name))
      .sort();
  }
}

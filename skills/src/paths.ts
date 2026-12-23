import { constants, existsSync, realpathSync } from "node:fs";
import { lstat, mkdir, open, realpath, rename, writeFile } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { Refused } from "./say.ts";

// Every design is read from inside the project, and every draft is saved there. A link could lead
// anywhere, so none is followed.

/** The project's top folder: the nearest one up with arch-desk.yaml, or with Git's own folder. */
export function projectRoot(cwd: string): string {
  const start = realpathSync(cwd);
  for (let at = start; ; at = dirname(at)) {
    if (existsSync(join(at, "arch-desk.yaml")) || existsSync(join(at, ".git"))) return at;
    if (dirname(at) === at) return start;
  }
}

export const isInside = (folder: string, path: string): boolean => {
  const rest = relative(folder, path);
  return rest !== ".." && !rest.startsWith(`..${sep}`) && !isAbsolute(rest);
};

/** The real path of something in the project. Refuses one outside it, or reached through a link. */
export async function inProject(root: string, cwd: string, path: string): Promise<string> {
  const at = resolve(realpathSync(cwd), path);
  if (!isInside(root, at)) {
    throw new Refused(`${path} is outside this project. Copy it into the project first.`);
  }
  const real = await realpath(at).catch(() => {
    throw new Refused(`There's nothing at ${path}.`);
  });
  if (real !== at) throw new Refused(`${path} goes through a link. Use the real file or folder.`);
  return at;
}

/** Reads a plain file. Refuses a link, even one swapped in after the path was checked. */
export async function readPlain(path: string, most: number, name: string): Promise<Buffer> {
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW).catch(
    (error: unknown) => {
      const { code } = error as NodeJS.ErrnoException;
      throw new Refused(
        code === "ENOENT"
          ? `There's nothing at ${name}.`
          : `${name} can't be opened, or is a link.`,
      );
    },
  );
  try {
    const { size, isFile } = await file.stat().then((s) => ({ size: s.size, isFile: s.isFile() }));
    if (!isFile) throw new Refused(`${name} isn't a plain file.`);
    if (size > most) throw new Refused(`${name} is too big. The most is ${String(most / 1e6)} MB.`);
    return await file.readFile();
  } finally {
    await file.close();
  }
}

/** Writes beside the file, then moves it into place. A link there is replaced, never followed. */
export async function writeSafely(path: string, text: string, mode = 0o644): Promise<void> {
  const draft = join(dirname(path), `.${randomBytes(6).toString("hex")}.tmp`);
  await writeFile(draft, text, { mode, flag: "wx" });
  await rename(draft, path);
}

/** Makes a folder in the project, one level at a time, refusing a link at any of them. */
export async function makeFolder(root: string, path: string): Promise<void> {
  if (!isInside(root, path)) throw new Refused("A review is saved inside the project.");
  let at = root;
  for (const part of relative(root, path).split(sep).filter(Boolean)) {
    at = join(at, part);
    await mkdir(at).catch((error: unknown) => {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    });
    if (!(await lstat(at)).isDirectory()) {
      throw new Refused(`${relative(root, at)} is a link or a file, so the review can't go there.`);
    }
  }
}

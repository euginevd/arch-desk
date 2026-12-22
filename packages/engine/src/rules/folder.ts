import { constants } from "node:fs";
import { lstat, open, readdir, realpath } from "node:fs/promises";
import { join, sep } from "node:path";
import { type LoadedRules, loadRulesFrom, type RulesReader } from "./load.ts";

// Rules from a folder on disk, for the skills. No server and no database.

/** Reads a folder on this computer. Links inside it are never followed. */
export async function folderReader(path: string): Promise<RulesReader> {
  // The folder the person named may itself be a link. Nothing below it may be.
  const root = await realpath(path);
  if (!(await lstat(root)).isDirectory()) throw new Error(`${path} isn't a folder.`);
  return {
    async list(folder) {
      const at = join(root, folder);
      const found = await lstat(at).catch((error: unknown) => {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
        throw error;
      });
      if (!found) return "missing";
      if (!found.isDirectory()) return "not-a-folder";
      const entries = await readdir(at, { withFileTypes: true });
      return Promise.all(
        entries.map(async (entry) => ({
          name: entry.name,
          type: entry.isFile()
            ? ("file" as const)
            : entry.isDirectory()
              ? ("folder" as const)
              : entry.isSymbolicLink()
                ? ("link" as const)
                : ("other" as const),
          size: (await lstat(join(at, entry.name))).size,
        })),
      );
    },
    async read(file) {
      const at = join(root, file);
      // Checked again when it's opened, in case the file was swapped for a link after the list.
      if ((await realpath(at)) !== at || !at.startsWith(root.endsWith(sep) ? root : root + sep)) {
        throw new Error(`${file} is outside the rules folder.`);
      }
      const handle = await open(at, constants.O_RDONLY | constants.O_NOFOLLOW);
      try {
        return await handle.readFile("utf8");
      } finally {
        await handle.close();
      }
    },
  };
}

/** Loads and checks the rules in a folder on disk: principles/, standards/ and patterns/. */
export async function loadRulesFolder(path: string): Promise<LoadedRules> {
  return loadRulesFrom(await folderReader(path));
}

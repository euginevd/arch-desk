import { type DesignFile, DESIGN_LIMITS, readDesignFile, Unreadable } from "@arch-desk/checks";
import { type RepoReader, repoPath } from "./repo.ts";

// A design that lives in a repo. Its documents are read at one commit, and nothing else is.

const READABLE = /\.(md|txt|mmd|drawio|svg)$/i;
/** Where a design usually is, when nobody says. */
const USUAL = ["", "docs", "design", "docs/design", "architecture", "docs/architecture"];

/**
 * The design's files: the one named, everything readable in the folder named, or what's in the
 * usual places. The caller pins the reader to a commit.
 */
export async function readDesignRepo(reader: RepoReader, path?: string): Promise<DesignFile[]> {
  let named: string | null;
  try {
    named = path === undefined ? null : repoPath(path);
  } catch {
    throw new Unreadable(`${path ?? ""} isn't a path in the repo.`);
  }
  const paths: string[] = [];
  if (named && READABLE.test(named)) paths.push(named);
  else {
    for (const folder of named === null ? USUAL : [named]) {
      for (const entry of await reader.list(folder)) {
        const at = folder ? `${folder}/${entry.name}` : entry.name;
        // A picture in the root is more likely a logo than a design.
        const fits = folder ? READABLE.test(entry.name) : /\.(md|mmd|drawio)$/i.test(entry.name);
        if (entry.type === "file" && fits) paths.push(at);
      }
    }
  }
  const files: DesignFile[] = [];
  let size = 0;
  for (const at of paths.slice(0, DESIGN_LIMITS.files)) {
    const text = await reader.read(at);
    size += text.length;
    if (size > DESIGN_LIMITS.text) {
      throw new Unreadable("There's too much here to read as one design. Name its file or folder.");
    }
    try {
      files.push(readDesignFile(at, new TextEncoder().encode(text)));
    } catch (error) {
      // A picture with no words in a docs folder isn't the design. One that was named is.
      if (named === at || !(error instanceof Unreadable)) throw error;
    }
  }
  if (!files.length) {
    throw new Unreadable(
      named === null
        ? "There's no design here that can be read. Name its file or folder."
        : `There's nothing to read at ${named}.`,
    );
  }
  return files;
}

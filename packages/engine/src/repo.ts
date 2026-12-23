// A repository a team reads: one repository, at one commit, read only.

/** The repository under review, read by the API at the pinned commit. Data, never instructions. */
export interface RepoScope {
  fullName: string;
  ref: string;
  commit: string;
  /** Top-level files and folders. */
  files: string[];
  readme: string | null;
  /** Reads the repository at the commit, read only. With it, the mapper maps the system first. */
  reader?: RepoReader;
}

/** The repository at one commit, read only. Paths are relative to its root. */
export interface RepoReader {
  list(path: string): Promise<{ name: string; type: "file" | "dir" }[]>;
  read(path: string): Promise<string>;
}

/** A path inside the repository: relative, no "..", no leading slash. */
export function repoPath(value: string): string {
  const path = value
    .trim()
    .replace(/^\.?\/+/, "")
    .replace(/\/+$/, "");
  if (path.split("/").some((part) => part === ".." || part === ".")) {
    throw new Error(`Not a path in the repository: ${value}`);
  }
  return path;
}

import { type LoadedRules, loadRulesFolder } from "@arch-desk/engine";
import type { Rule, RulesVersion } from "@arch-desk/schemas";
import {
  type Connection,
  folderFrom,
  folderToSave,
  loadConnection,
  saveConnection,
} from "./config.ts";
import { loadRulesRepo } from "./git.ts";
import { HOW_TO_CONNECT, Refused, type World } from "./say.ts";

export interface RulesInUse {
  rules: Rule[];
  from: RulesVersion & { branch: string | null };
}

/** The same bar as publishing a version in the app: every file has to be right. */
function whole({ rules, problems }: LoadedRules): Rule[] {
  if (!problems.length) return rules;
  const shown = problems.slice(0, 20).map((each) => `- ${each}`);
  const more = problems.length - shown.length;
  throw new Refused(
    [
      "These rules can't be used yet. Fix them at their source, then try again:",
      ...shown,
      ...(more > 0 ? [`- And ${String(more)} more.`] : []),
    ].join("\n"),
  );
}

const fromFolder = (path: string, shown: string) =>
  loadRulesFolder(path).then(whole, () => {
    throw new Refused(`The rules folder can't be read: ${shown}\n${HOW_TO_CONNECT}`);
  });

/** Checks that the rules load, then saves where they are. */
export async function connect(
  source: { repo: string } | { folder: string },
  branch: string | undefined,
  root: string,
  world: World,
): Promise<{ connection: Connection; count: number }> {
  let connection: Connection;
  let count: number;
  if ("folder" in source) {
    if (branch) throw new Refused("A folder has no branch. Leave --branch out.");
    count = (await fromFolder(source.folder, source.folder)).length;
    connection = { folder: folderToSave(root, source.folder) };
  } else {
    const loaded = await loadRulesRepo(source.repo, branch, world);
    count = whole(loaded).length;
    connection = { repo: source.repo, branch: loaded.branch, commit: loaded.commit };
  }
  await saveConnection(root, connection);
  return { connection, count };
}

/** The rules a review uses: the newest on the branch, or what's in the folder now. */
export async function rulesInUse(root: string, world: World): Promise<RulesInUse> {
  const connection = await loadConnection(root);
  if (!connection) {
    throw new Refused(
      `This project has no rules yet, so the review can't start.\n${HOW_TO_CONNECT}`,
    );
  }
  const loadedAt = world.now();
  if ("folder" in connection) {
    const rules = await fromFolder(folderFrom(root, connection.folder), connection.folder);
    // The draft goes to other people, so it names the folder and not where it is on this computer.
    const source = connection.folder.startsWith(".")
      ? connection.folder
      : `Folder ${connection.folder.split(/[\\/]/).filter(Boolean).at(-1) ?? ""}`;
    return { rules, from: { source, version: null, commit: null, loadedAt, branch: null } };
  }
  const { repo, branch } = connection;
  const loaded = await loadRulesRepo(repo, branch, world);
  const rules = whole(loaded);
  if (loaded.commit !== connection.commit) {
    await saveConnection(root, { repo, branch, commit: loaded.commit });
  }
  return { rules, from: { source: repo, version: null, commit: loaded.commit, loadedAt, branch } };
}

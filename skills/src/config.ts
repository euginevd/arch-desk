import { lstat } from "node:fs/promises";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { homedir } from "node:os";
import { parse, stringify } from "yaml";
import { z } from "zod";
import { isInside, readPlain, writeSafely } from "./paths.ts";
import { Refused } from "./say.ts";

// arch-desk.yaml says where the project's rules are. It's shared with everyone on the project, so
// it holds nothing secret, and it's read as data: it can only name a repo, a branch or a folder.

export const CONFIG = "arch-desk.yaml";

const HTTPS = /^https:\/\/[a-z0-9.-]+(?::\d+)?(?:\/[\w.~-]+)+$/i;
const SSH = /^(?:ssh:\/\/)?[a-z_][\w-]*@[a-z0-9][a-z0-9.-]*(?::\d+\/|[:/])[\w~][\w./~-]*$/i;
/** An address git can read, with no password in it and nothing git could take for an option. */
const isRepo = (url: string) =>
  (HTTPS.test(url) || SSH.test(url)) && !url.split("/").includes("..") && url.length <= 300;

export const BranchSchema = z
  .string()
  .max(200)
  .regex(/^(?!.*(?:\.\.|\/\/|@\{))[\w][\w./-]*(?<![./])$/, "That isn't a branch's name.");

const RulesSchema = z.union([
  z.strictObject({
    repo: z.string().refine(isRepo, "That isn't a repo's address."),
    branch: BranchSchema,
    /** The version the last review used. Each review gets the newest. */
    commit: z.string().regex(/^[0-9a-f]{40}$/),
  }),
  z.strictObject({ folder: z.string().min(1).max(1000) }),
]);
const ConfigSchema = z.strictObject({ rules: RulesSchema });
export type Connection = z.infer<typeof RulesSchema>;

/** What someone typed after connect: a repo's address, or a folder. */
export async function readSource(
  typed: string,
  cwd: string,
): Promise<{ repo: string } | { folder: string }> {
  const text = typed.trim();
  if (!text) throw new Refused("Say where the rules are.");
  const path = resolve(cwd, text.replace(/^~(?=$|[\\/])/, homedir()));
  const looksLocal = /^(?:[.~]|[\\/]|[a-z]:[\\/])/i.test(text);
  if (looksLocal || (!isRepo(text) && (await lstat(path).catch(() => null)))) {
    return { folder: path };
  }
  if (/^[\w-][\w.-]*\/[\w-][\w.-]*$/.test(text)) return { repo: `https://github.com/${text}` };
  if (isRepo(text)) return { repo: text.replace(/\/+$/, "") };
  if (/^https?:\/\/[^/]*@/i.test(text)) {
    throw new Refused(
      "Leave the name and password out of the address. arch-desk uses your own Git sign-in.",
    );
  }
  throw new Refused(
    "That isn't a repo or a folder. Give owner/repo, a full https or SSH address, or a folder.",
  );
}

export async function loadConnection(root: string): Promise<Connection | null> {
  if (!(await lstat(join(root, CONFIG)).catch(() => null))) return null;
  const text = (await readPlain(join(root, CONFIG), 10_000, CONFIG)).toString("utf8");
  let value: unknown;
  try {
    value = parse(text, { schema: "core", maxAliasCount: 0, prettyErrors: false });
  } catch {
    value = null;
  }
  const read = ConfigSchema.safeParse(value);
  if (!read.success) throw new Refused(`${CONFIG} isn't right. Run connect again to replace it.`);
  return read.data.rules;
}

export async function saveConnection(root: string, rules: Connection): Promise<void> {
  const note =
    "# Where arch-desk finds this project's rules. Run its connect command to change it.\n";
  await writeSafely(join(root, CONFIG), note + stringify({ rules }));
}

/** A folder in the project is saved from its top, so it works for everyone who has the project. */
export const folderToSave = (root: string, path: string): string =>
  isInside(root, path) ? `./${relative(root, path).split(sep).join("/")}` : path;

export const folderFrom = (root: string, saved: string): string =>
  isAbsolute(saved) ? saved : resolve(root, saved);

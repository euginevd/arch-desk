import type { LibraryPage } from "@arch-desk/schemas";
import { capped, readEach, RULES_LIMITS, type RulesReader } from "./load.ts";

// The blueprints, the roadmap and the capability map, from the same repo and commit as the rules. They're for people to
// read in the Architecture library. No review uses them, so a problem in one never holds up the rules.

export const BLUEPRINTS_FOLDER = "blueprints";
export const ROADMAP = { folder: "docs", file: "roadmap.md" } as const;
const ROADMAP_PATH = `${ROADMAP.folder}/${ROADMAP.file}`;
/** What the organisation does, and the systems behind each part (live-systems.ts reads its table). */
export const CAPABILITIES = { folder: "docs", file: "business.md" } as const;
const CAPABILITIES_PATH = `${CAPABILITIES.folder}/${CAPABILITIES.file}`;
/** A blueprint is a whole design to copy, so there are only ever a few. */
const MOST = 50;

/** Words without their marks, links or pictures. */
const plain = (line: string) =>
  line
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[*_`]/g, "")
    .trim();
const cut = (text: string, most: number) =>
  text.length > most ? `${text.slice(0, most - 1).trimEnd()}…` : text;

/** One page: its title, the first thing it says, and the rest as it was written. */
export function parsePage(path: string, source: string): LibraryPage | null {
  // The database can't store a null character, and the other one means the bytes weren't UTF-8.
  if (/[\0\uFFFD]/.test(source)) return null;
  const kind =
    path === ROADMAP_PATH ? "roadmap" : path === CAPABILITIES_PATH ? "capabilities" : "blueprint";
  const file = (path.split("/").at(-1) ?? "").replace(/\.md$/i, "");
  const lines = source.replace(/^\uFEFF/, "").split(/\r\n|\n|\r/);
  const at = lines.findIndex((line) => /^#\s+\S/.test(line));
  const rest = lines.slice(at + 1);
  const first = rest.map(plain).find((line) => line && !/^[#|>-]*$/.test(line)) ?? "";
  // A line such as "- Use it for: every app." says it without its label.
  const about = first.replace(/^[-+]\s+/, "").replace(/^use it for:\s*/i, "");
  return {
    // A blueprint can have the same name as the roadmap.
    id: kind === "blueprint" ? `blueprint-${file}` : kind,
    kind,
    name: cut((at >= 0 && plain((lines[at] ?? "").replace(/^#\s+/, ""))) || file, 120),
    about: cut(about.charAt(0).toUpperCase() + about.slice(1), 300),
    text: rest.join("\n").trim(),
    path,
  };
}

/** Reads the pages that are there. A repo with none has an empty list, and nothing is wrong. */
export async function loadPagesFrom(
  reader: RulesReader,
): Promise<{ pages: LibraryPage[]; problems: string[] }> {
  const problems: string[] = [];
  const within = async (folder: string) => {
    const entries = await reader.list(folder);
    return typeof entries === "string" ? [] : entries.filter((each) => each.type === "file");
  };
  const [blueprints, docs] = await Promise.all([within(BLUEPRINTS_FOLDER), within(ROADMAP.folder)]);
  const found = [
    ...blueprints
      .filter(({ name }) => /\.md$/i.test(name) && !/^readme\.md$/i.test(name))
      .map((each) => ({ ...each, path: `${BLUEPRINTS_FOLDER}/${each.name}` })),
    ...docs
      .filter(({ name }) => name === ROADMAP.file || name === CAPABILITIES.file)
      .map((each) => ({ ...each, path: `${ROADMAP.folder}/${each.name}` })),
  ];
  const paths = found
    .filter(({ path, size = 0 }) => {
      const fits = size <= RULES_LIMITS.fileBytes;
      if (!fits) problems.push(`${path}: The file is too big, so it isn't in the library.`);
      return fits;
    })
    .map(({ path }) => path)
    .sort();
  if (paths.length > MOST)
    problems.push(`Only the first ${String(MOST)} pages are in the library.`);
  const pages: LibraryPage[] = [];
  await readEach(reader, paths.slice(0, MOST), problems, (path, text) => {
    const page = parsePage(path, text);
    if (page) pages.push(page);
    else problems.push(`${path}: This isn't plain UTF-8 text.`);
  });
  return { pages: pages.sort((a, b) => a.name.localeCompare(b.name)), problems: capped(problems) };
}

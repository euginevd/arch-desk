import { createHash } from "node:crypto";
import { partsOf } from "@arch-desk/checks";
import {
  BLUEPRINTS_FOLDER,
  ROADMAP,
  RULES_LIMITS,
  type RulesEntry,
  type RulesReader,
  SYSTEMS_FOLDER,
} from "@arch-desk/engine";
import { RULE_FOLDERS, RULE_TYPES } from "@arch-desk/schemas";

// Standards someone uploads: files, folders and zips, in any mix. This only works out which files
// are standards and which folder each belongs in. They're then read and checked exactly as a repo's
// are. Nothing is written to disk, and a path in a zip is only ever a label.

/** One file as it was sent. `path` has its folders, when it came in one. */
export interface Sent {
  path: string;
  bytes: Uint8Array;
}

/** What's sent can't be used, in words for the person. */
export class UploadRefused extends Error {}

export const UPLOAD_BYTES = 10 * 1024 * 1024;
const MOST_FILES = 5000;
/** A zip can say it's small and unpack to far more. This is the most that's ever opened. */
const MOST_OPENED = 20 * 1024 * 1024;

const FOLDERS: readonly string[] = [
  ...RULE_TYPES.map((type) => RULE_FOLDERS[type]),
  SYSTEMS_FOLDER,
  BLUEPRINTS_FOLDER,
];
/** Markdown that's about the files beside it. */
const ABOUT = /^(readme|licen[cs]e|changelog|contributing|security|code_of_conduct)\.md$/i;

interface Found {
  parts: string[];
  size: number;
  open: () => string;
}

const partsIn = (path: string) =>
  path
    .replaceAll("\\", "/")
    .split("/")
    .filter((part) => part && part !== "." && part !== "..");

/** What a computer adds by itself, such as a Mac's zip. */
const isHidden = (parts: readonly string[]) =>
  parts.some((part) => part.startsWith(".") || part === "__MACOSX");

function unzipped(name: string, bytes: Uint8Array): Found[] {
  const unread = `${name} isn't a zip that can be opened. Zip the files again, with no password.`;
  const parts = partsOf(bytes);
  if (!parts) throw new UploadRefused(unread);
  if (parts.length > MOST_FILES) throw new UploadRefused(`${name} has too many files in it.`);
  return parts
    .filter((part) => !part.name.endsWith("/"))
    .map((part) => ({
      parts: partsIn(part.name),
      size: part.size,
      open() {
        try {
          // A byte over what it says stops it, whatever the zip claims.
          return part.open(RULES_LIMITS.fileBytes + 1).toString("utf8");
        } catch {
          throw new UploadRefused(unread);
        }
      },
    }));
}

/** Where a loose file belongs, from the type at its top. One with none is read as a standard. */
function folderFor(text: string): string {
  const said = /^type:\s*["']?(\w+)/m.exec(text.split(/^---\s*$/m)[1] ?? "")?.[1];
  const type = RULE_TYPES.find((each) => each === said?.toLowerCase());
  return RULE_FOLDERS[type ?? "standard"];
}

/** Each standard by the path a repo would have it at. */
export function standardsIn(sent: readonly Sent[]): Map<string, { text: string; size: number }> {
  // Each zip, each folder and each loose file is looked at by itself.
  const groups = new Map<string, Found[]>();
  for (const [i, { path, bytes }] of sent.entries()) {
    const parts = partsIn(path);
    const name = parts.at(-1) ?? "";
    if (/\.zip$/i.test(name)) {
      groups.set(`zip ${String(i)}`, unzipped(name, bytes));
      continue;
    }
    const key = parts.length > 1 ? `folder ${parts[0] ?? ""}` : `file ${String(i)}`;
    const found = {
      parts,
      size: bytes.byteLength,
      open: () => Buffer.from(bytes).toString("utf8"),
    };
    const group = groups.get(key);
    if (group) group.push(found);
    else groups.set(key, [found]);
  }

  const files = new Map<string, { text: string; size: number }>();
  let opened = 0;
  const add = (folder: string, name: string, size: number, text: string) => {
    let path = `${folder}/${name}`;
    // Two files with one name are both kept, so the check can say if they clash.
    for (let n = 2; files.has(path); n++) {
      path = `${folder}/${name.replace(/(\.md)?$/i, `-${String(n)}$1`)}`;
    }
    files.set(path, { text, size });
  };
  const read = (file: Found) => {
    // One that's too big is never opened. The check names it.
    if (file.size > RULES_LIMITS.fileBytes) return "";
    const text = file.open();
    opened += Buffer.byteLength(text);
    if (opened > MOST_OPENED) throw new UploadRefused("That's too much at once. Send less.");
    return text;
  };

  for (const group of groups.values()) {
    const shown = group.filter((file) => !isHidden(file.parts));
    const at = (file: Found) => file.parts.slice(0, -1).findIndex((part) => FOLDERS.includes(part));
    const depths = shown.map(at).filter((depth) => depth >= 0);
    if (depths.length) {
      // It's laid out like a repo. The folders nearest the top are the ones that count.
      const top = Math.min(...depths);
      for (const file of shown) {
        // The roadmap is one file, beside pages that aren't for the library.
        const [folder, name] = file.parts.slice(top);
        if (folder === ROADMAP.folder && name === ROADMAP.file && file.parts.length === top + 2) {
          add(folder, name, file.size, read(file));
        }
      }
      for (const file of shown) {
        if (at(file) !== top) continue;
        const folder = file.parts[top] ?? "";
        const name = file.parts.at(-1) ?? "";
        if (!/\.md$/i.test(name) || ABOUT.test(name)) continue;
        // A folder inside one of these is flattened. Nobody sees where it was, only what it says.
        add(folder, name, file.size, read(file));
      }
      continue;
    }
    for (const file of shown) {
      const name = file.parts.at(-1) ?? "";
      if (!/\.md$/i.test(name) || ABOUT.test(name)) continue;
      const text = read(file);
      add(folderFor(text), name, file.size, text);
    }
  }
  if (!files.size) {
    throw new UploadRefused(
      "There are no standards in that. Each one is a Markdown file (.md), by itself, in a folder or in a zip.",
    );
  }
  return files;
}

/** The files as a repo would hand them over, and a fingerprint that stands in for the commit. */
export function uploadedRules(sent: readonly Sent[]): { commit: string; reader: RulesReader } {
  const files = standardsIn(sent);
  const print = createHash("sha256");
  for (const path of [...files.keys()].sort()) {
    const { text = "", size = 0 } = files.get(path) ?? {};
    print.update(JSON.stringify([path, size, text]));
  }
  return {
    commit: print.digest("hex").slice(0, 40),
    reader: {
      list(folder) {
        const inside: RulesEntry[] = [...files]
          .filter(([path]) => path.startsWith(`${folder}/`))
          .map(([path, { size }]) => ({ name: path.slice(folder.length + 1), type: "file", size }));
        return Promise.resolve(inside.length ? inside : "missing");
      },
      read: (path) => Promise.resolve(files.get(path)?.text ?? ""),
    },
  };
}

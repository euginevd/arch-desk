import { lstat, readdir } from "node:fs/promises";
import { basename, dirname, extname, join } from "node:path";
import {
  type DesignFile,
  DESIGN_FILE_TYPES,
  DESIGN_LIMITS,
  intake,
  readDesignFile,
  Unreadable,
  WHAT_TO_ADD,
} from "@arch-desk/checks";
import type { ReviewedDesign } from "@arch-desk/architecture";
import { inProject, readPlain } from "./paths.ts";
import { Refused } from "./say.ts";

/** One with words in it. A picture has none, and only the web app can redraw one. */
const isReadable = (name: string) =>
  (DESIGN_FILE_TYPES as readonly string[]).includes(extname(name).toLowerCase()) &&
  !/\.(png|jpe?g)$/i.test(name);

export interface FoundDesign {
  design: Omit<ReviewedDesign, "version">;
  kind: "document" | "diagram";
  files: string[];
  /** Where its reviews are saved: a folder beside it. */
  reviews: string;
}

/** Reads the design and runs the same intake as the web app. No model is used. */
export async function readDesign(
  paths: string[],
  name: string | undefined,
  root: string,
  cwd: string,
): Promise<FoundDesign> {
  if (!paths.length) throw new Refused("Say which document, diagram or folder holds the design.");
  const files: { path: string; named: boolean }[] = [];
  let reviews = "";
  for (const path of paths) {
    const at = await inProject(root, cwd, path);
    if (!(await lstat(at)).isDirectory()) {
      files.push({ path: at, named: true });
      reviews ||= join(dirname(at), `${basename(at, extname(at))}-review`);
      continue;
    }
    for (const entry of (await readdir(at, { withFileTypes: true })).sort((a, b) =>
      a.name < b.name ? -1 : 1,
    )) {
      // A link isn't a plain file, so it's left out here.
      if (entry.isFile() && !entry.name.startsWith(".") && isReadable(entry.name)) {
        files.push({ path: join(at, entry.name), named: false });
      }
    }
    reviews ||= at === root ? join(root, "design-review") : `${at}-review`;
  }
  if (files.length > DESIGN_LIMITS.files) {
    throw new Refused(
      `There are ${String(files.length)} files here, and the most is ${String(DESIGN_LIMITS.files)}. Name the ones that hold the design.`,
    );
  }

  const read: DesignFile[] = [];
  let bytes = 0;
  for (const { path, named } of files) {
    const file = basename(path);
    const content = await readPlain(path, DESIGN_LIMITS.bytes, file);
    bytes += content.byteLength;
    if (bytes > DESIGN_LIMITS.bytes) throw new Refused("The files are too big together.");
    try {
      read.push(readDesignFile(file, content));
    } catch (error) {
      if (!(error instanceof Unreadable)) throw error;
      // A picture with no words, in a folder, isn't the design. One that was named is.
      if (named || !/\.(svg|drawio)$/i.test(file)) throw new Refused(error.message);
    }
  }
  const names = read.map((file) => file.name);
  if (new Set(names).size < names.length) throw new Refused("Two files have the same name.");
  if (!read.length) throw new Refused("There's no design there that can be read.");

  const found = intake(read);
  if (found.text.length > DESIGN_LIMITS.text) {
    throw new Refused("There's too much here to read as one design. Name the files that matter.");
  }
  const { summary, diagram, data, systems } = found.parts;
  if (!summary || !diagram || !data || !systems) {
    throw new Refused(
      [
        "The design isn't ready for a review. Add a heading for each of these, with something under it:",
        ...found.missing.map((part) => `- ${WHAT_TO_ADD[part]}`),
        "No model was used.",
      ].join("\n"),
    );
  }
  const title = /^#\s+(.+?)\s*#*$/m.exec(read.find((file) => !file.diagram)?.text ?? "")?.[1];
  const called = (name ?? title ?? basename(reviews).replace(/-review$/, "")).trim().slice(0, 300);
  return {
    design: {
      id:
        called
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-|-$/g, "")
          .slice(0, 60) || "design",
      name: called || "Design",
      parts: { summary, diagram, data, systems },
      text: found.text,
    },
    kind: read.every((file) => file.diagram) ? "diagram" : "document",
    files: names,
    reviews,
  };
}

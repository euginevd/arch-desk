import { lstat, readdir } from "node:fs/promises";
import { join, relative } from "node:path";
import {
  checkSavedReview,
  type FinishedReview,
  type SavedReview,
  saveReview,
} from "@arch-desk/architecture";
import { DESIGN_RESULT_LABEL } from "@arch-desk/schemas";
import { findingsPage, recordPage } from "./page.ts";
import { makeFolder, readPlain, writeSafely } from "./paths.ts";
import { Refused } from "./say.ts";

// The finished review, in a folder beside the design: two pages for people, and one file for the
// web app to load. Each version of the design keeps its own.

const FILE = "review.json";

/** The versions reviewed before, newest first. */
async function savedBefore(folder: string): Promise<SavedReview[]> {
  const found = await lstat(folder).catch(() => null);
  if (!found) return [];
  if (!found.isDirectory()) throw new Refused(`${folder} is a link or a file. Move it first.`);
  const versions = (await readdir(folder, { withFileTypes: true }))
    .flatMap((entry) => {
      const number = /^version-([1-9]\d{0,3})$/.exec(entry.name)?.[1];
      return number && entry.isDirectory() ? [Number(number)] : [];
    })
    .sort((a, b) => b - a);
  const reviews: SavedReview[] = [];
  for (const version of versions) {
    const name = `version-${String(version)}/${FILE}`;
    const text = (await readPlain(join(folder, name), 20_000_000, name)).toString("utf8");
    let value: unknown = null;
    try {
      value = JSON.parse(text);
    } catch {
      // Not JSON, so the check below says it's no good.
    }
    const read = checkSavedReview(value, null);
    if (!read.ok || read.review.design.version !== version) {
      throw new Refused(
        `The review saved in version-${String(version)} was changed or damaged. Put it back, or move its folder away.`,
      );
    }
    reviews.push(read.review);
  }
  return reviews;
}

/** Which version of the design this is, and what the one before left open. */
export async function versionOf(
  folder: string,
  sha256: string,
): Promise<{ version: number; earlier: SavedReview["earlier"] }> {
  const saved = await savedBefore(folder);
  // The same words again is the same version, and its draft is replaced.
  const same = saved[0]?.design.sha256 === sha256;
  const before = saved.slice(same ? 1 : 0);
  const [last] = before;
  return {
    version: (saved[0]?.design.version ?? 0) + (same ? 0 : 1),
    earlier: {
      findings: last?.findings.filter((each) => each.status !== "fixed") ?? [],
      decisions: before.map(
        (each) =>
          `Version ${String(each.design.version)}: drafted "${DESIGN_RESULT_LABEL[each.draft.result]}" in a coding agent. Nobody has signed it.`,
      ),
    },
  };
}

export async function save(
  root: string,
  folder: string,
  finished: FinishedReview,
): Promise<{ review: SavedReview; at: string }> {
  const review = saveReview(finished);
  const at = join(folder, `version-${String(review.design.version)}`);
  await makeFolder(root, at);
  await writeSafely(join(at, "findings.md"), findingsPage(review));
  await writeSafely(join(at, "decision-record.md"), recordPage(review));
  await writeSafely(join(at, FILE), `${JSON.stringify(review, null, 2)}\n`);
  return { review, at: relative(root, at) };
}

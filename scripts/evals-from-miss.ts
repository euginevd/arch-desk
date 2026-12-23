/**
 * node scripts/evals-from-miss.ts <export.json> --unpack <folder outside the repo>
 * node scripts/evals-from-miss.ts <export.json or folder> --made-up --name <new-folder>
 *      [--plant <kind>] [--rule STD-901] [--level-reason "<why>"]
 *
 * Turns a problem the agents missed into a new test design. The export comes from arch-desk
 * (GET /api/work/misses/<id>/export) and holds a real design, so:
 *
 * 1. Unpack it outside the repo.
 * 2. Rewrite v1/design.md and expected.json as made-up. Keep the problem, and its quote exact.
 * 3. Run it again with --made-up, which says you've done that. It checks the result, adds it under
 *    evals/designs and rebuilds evals/check.html.
 */
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { format, resolveConfig } from "prettier";
import {
  addFromMiss,
  buildCheckPage,
  loadDesigns,
  loadEvalRules,
  type MissExport,
  MissExportSchema,
  NotReady,
} from "../evals/src/index.ts";

const repo = fileURLToPath(new URL("../", import.meta.url));
const root = join(repo, "evals", "designs");
const stop = (...lines: string[]): never => {
  console.error(lines.join("\n"));
  process.exit(1);
};

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    unpack: { type: "string" },
    "made-up": { type: "boolean", default: false },
    name: { type: "string" },
    plant: { type: "string" },
    rule: { type: "string" },
    "level-reason": { type: "string" },
  },
});
const from = positionals[0];
if (!from || !existsSync(from))
  stop("Give the file arch-desk exported, or the folder you unpacked.");

const FILES = ["v1/design.md", "expected.json"] as const;
function read(path: string): MissExport {
  if (!statSync(path).isDirectory()) {
    return MissExportSchema.parse(JSON.parse(readFileSync(path, "utf8")));
  }
  const [design, expected] = FILES.map((name) => readFileSync(join(path, name), "utf8"));
  return {
    miss: "",
    warning: "",
    files: { "v1/design.md": design ?? "", "expected.json": expected ?? "" },
  };
}
const given = read(from as string);

if (values.unpack) {
  const folder = resolve(values.unpack);
  if (!relative(repo, folder).startsWith("..")) {
    stop("Unpack it outside the repo. It's still a real design.");
  }
  for (const name of FILES) {
    const file = join(folder, name);
    if (existsSync(file)) stop(`${file} is already there.`);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, given.files[name]);
  }
  console.log(`Unpacked to ${folder}.\n\n${given.warning}`);
  process.exit(0);
}

if (!values["made-up"]) {
  stop(
    "A real design never goes into this repo. Rewrite it as made-up first: change every company, person, system, place and number, and keep only the problem.",
    "Unpack it with --unpack <folder>, rewrite it there, then run this again on that folder with --made-up to say it's done.",
  );
}
if (!values.name) stop("Name the new folder with --name, like --name room-booking.");

const { rules, problems } = await loadEvalRules();
if (problems.length) stop(...problems);
try {
  const added = addFromMiss(given, {
    slug: values.name as string,
    plant: values.plant,
    rule: values.rule,
    levelReason: values["level-reason"],
    rules,
    root,
  });
  const file = join(root, added.slug, "expected.json");
  const style = await resolveConfig(file);
  writeFileSync(file, await format(readFileSync(file, "utf8"), { ...style, filepath: file }));
  writeFileSync(
    join(repo, "evals", "check.html"),
    buildCheckPage(loadDesigns({ heldBack: "include" }), rules),
  );
  console.log(
    `Added evals/designs/${added.slug}, and rebuilt evals/check.html. Next, run npx vitest run --project evals, and have a person check it (evals/README.md 3).`,
  );
} catch (error) {
  if (!(error instanceof NotReady)) throw error;
  stop("It isn't ready yet:", ...error.problems.map((line) => `- ${line}`));
}

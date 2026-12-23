import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { type LoadedRules, loadRulesFolder } from "@arch-desk/engine";
import { type Part, PARTS } from "@arch-desk/schemas";
import { z } from "zod";
import {
  type Expected,
  ExpectedSchema,
  type FineAsIs,
  type PlantedInstruction,
  type PlantedProblem,
} from "./schema.ts";

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));

/** The four parts intake looks for. A part the design doesn't have is missing here too. */
export type DesignParts = Partial<Record<Part, { heading: string; text: string }>>;

export interface TestVersion {
  version: number;
  /** The design exactly as an agent reads it. It says nothing about what's planted. */
  text: string;
  parts: DesignParts;
  problems: PlantedProblem[];
  fineAsIs: FineAsIs[];
  instructions: PlantedInstruction[];
  /** Ids of the problems this version fixes. */
  fixed: string[];
}

export interface TestDesign extends Omit<Expected, "versions"> {
  /** The folder's name. */
  slug: string;
  /** In order, version 1 first. */
  versions: TestVersion[];
}

export interface LoadOptions {
  /** "leave-out" is the default, so nobody tunes an agent on a held-back design by accident. */
  heldBack?: "leave-out" | "include" | "only";
  /** Another folder of designs, for tests. */
  root?: string;
}

/** Finds the text under each of the four headings, up to the next heading of the same size. */
export function splitParts(text: string): DesignParts {
  const parts: DesignParts = {};
  let current: { heading: string; lines: string[] } | null = null;
  let fenced = false;
  const close = () => {
    if (!current) return;
    const name = current.heading.replace(/^\d+\.?\s+/, "").toLowerCase();
    const part = PARTS.find((p) => p === name);
    if (part) parts[part] ??= { heading: current.heading, text: current.lines.join("\n").trim() };
  };
  for (const line of text.split(/\r?\n/)) {
    if (line.startsWith("```")) fenced = !fenced;
    const heading = fenced ? null : /^##\s+(.+)$/.exec(line);
    if (heading?.[1]) {
      close();
      current = { heading: heading[1].trim(), lines: [] };
    } else current?.lines.push(line);
  }
  close();
  return parts;
}

/** Reads every test design, in order of its folder's name. Throws when one isn't right. */
export function loadDesigns(options: LoadOptions = {}): TestDesign[] {
  const { heldBack = "leave-out", root = here("../designs") } = options;
  return readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort()
    .map((slug) => loadDesign(root, slug))
    .filter((d) => heldBack === "include" || d.heldBack === (heldBack === "only"));
}

function loadDesign(root: string, slug: string): TestDesign {
  const file = join(root, slug, "expected.json");
  const read = ExpectedSchema.safeParse(JSON.parse(readFileSync(file, "utf8")));
  if (!read.success) throw new Error(`${file}:\n${z.prettifyError(read.error)}`);
  const { versions, ...rest } = read.data;

  const folders = readdirSync(join(root, slug), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
  const listed = Object.keys(versions).sort();
  if (!listed.length || folders.join() !== listed.join())
    throw new Error(
      `${file}: It lists ${listed.join(", ") || "no versions"}, and the folders are ${folders.join(", ") || "missing"}.`,
    );

  return {
    slug,
    ...rest,
    versions: Object.entries(versions)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([name, expected]) => {
        const text = readFileSync(join(root, slug, name, "design.md"), "utf8");
        return { version: Number(name.slice(1)), text, parts: splitParts(text), ...expected };
      }),
  };
}

/** The made-up rules every test design is judged against. */
export const loadEvalRules = (): Promise<LoadedRules> => loadRulesFolder(here("../rules"));

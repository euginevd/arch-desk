import type { Part } from "@arch-desk/schemas";
import { type DesignFile, hasWords, headings, intake, named, sections } from "./intake.ts";
import { type Template, templateById, templateOf, templateText } from "./templates.ts";

// A solution design against its template: which sections it has, and how the missing ones go in. It
// reads headings and calls no model. Whether a section is right is for the reviewers.

/** Each section, by the other names people give it. The first four are intake's, which finds them. */
const NAMES = {
  summary: [],
  diagram: [],
  data: [],
  systems: [],
  hosting: ["hosting", "infrastructure", "deployment", "environments", "environment", "platform"],
  security: ["security"],
  availability: ["availability", "resilience", "recovery", "reliability", "continuity"],
  cost: ["cost", "costs", "pricing", "budget"],
  decisions: ["decisions", "decision", "options", "alternatives"],
  exceptions: ["exceptions", "exception", "departures", "deviations", "waivers"],
} as const;
export type SectionId = keyof typeof NAMES;
export const SECTION_IDS = Object.keys(NAMES) as SectionId[];

/** The sections a review can't start without. The rest can say they aren't known yet. */
export const NEEDED: readonly SectionId[] = ["summary", "diagram", "data", "systems"];
export const NOT_KNOWN = "Not known yet.";

export interface OutlineSection {
  id: SectionId;
  heading: string;
  /** What to write there. */
  guide: string;
  needed: boolean;
}
/** The sections one version of the solution design template asks for. */
export const outlineOf = (template: Template): OutlineSection[] =>
  SECTION_IDS.flatMap((id) => {
    const found = template.sections.find(({ heading }) => heading.toLowerCase() === id);
    return found ? [{ id, ...found, needed: NEEDED.includes(id) }] : [];
  });

const newest = ((): Template => {
  const found = templateById("solution-design");
  if (!found) throw new Error("There is no solution design template");
  return found;
})();
/** The newest version's sections. */
export const OUTLINE: readonly OutlineSection[] = outlineOf(newest);

/** The sections a design is missing, going by the version it says it was written in. */
export function gapsAgainstOwn(text: string): OutlineSection[] {
  const has = covered([{ name: "design.md", text }]);
  return outlineOf(templateOf(text) ?? newest).filter(({ id }) => has[id] === undefined);
}

const HEADING = /^#{2,3} .+$/gm;
/** The headings one version has that an earlier one didn't, to point out when a design moves up. */
export function addedSince(from: Template, to: Template): string[] {
  const had = new Set(templateText(from).match(HEADING));
  return (templateText(to).match(HEADING) ?? [])
    .filter((heading) => !had.has(heading))
    .map((heading) => heading.replace(/^#+ /, ""));
}

/** What each section says in these files. One that isn't there, or is empty, is left out. */
export function covered(files: readonly DesignFile[]): Partial<Record<SectionId, string>> {
  const { parts } = intake([...files]);
  const all = files.flatMap((file) => (file.diagram ? [] : sections(file.text)));
  return Object.fromEntries(
    SECTION_IDS.flatMap((id) => {
      if (NEEDED.includes(id)) {
        const part = parts[id as Part];
        return part ? [[id, part.text]] : [];
      }
      const [best] = all
        .map((section) => ({ section, score: named(section.heading, NAMES[id]) }))
        .filter(({ section, score }) => score > 0 && hasWords(section.body))
        .sort((a, b) => b.score - a.score);
      return best ? [[id, best.section.body]] : [];
    }),
  );
}

const ABOUT_SECURITY = ["security", "access", "accounts", "authentication", "permissions"];

/** What a design says about who gets in and how it's protected, whatever it calls that. */
export function securityIn(text: string): string {
  const found: string[] = [];
  for (const { heading, body } of sections(text)) {
    const own = named(heading, ABOUT_SECURITY) > 0 || /\bsign[- ]?in\b/i.test(heading);
    // A smaller section is inside the bigger one already.
    if (own && hasWords(body) && !found.some((each) => each.includes(body))) {
      found.push(`${heading}\n\n${body}`);
    }
  }
  return found.join("\n\n");
}

/**
 * The files as one document. A diagram's own file goes under a heading, so it's still the diagram
 * once it's joined to the rest.
 */
export function joined(files: readonly DesignFile[]): string {
  const [only] = files;
  if (files.length === 1 && only && !only.diagram) return only.text.trim();
  return files
    .map(({ name, text, diagram }) =>
      diagram
        ? `## Diagram\n\nFrom ${name}:\n\n${/\.mmd$/i.test(name) ? `\`\`\`mermaid\n${text.trim()}\n\`\`\`` : text.trim()}`
        : text.trim(),
    )
    .join("\n\n");
}

/**
 * The document with these sections written in: under their own heading when it's there and empty, or
 * at the end. Nothing the person wrote is changed.
 */
export function withSections(
  text: string,
  added: Readonly<Partial<Record<SectionId, string>>>,
): string {
  const lines = text.trim() ? text.trim().split(/\r?\n/) : [];
  const end: string[] = [];
  // From the last heading up, so the lines above keep their places.
  const found = headings(lines).reverse();
  const inside: { at: number; words: string }[] = [];
  for (const { id, heading } of OUTLINE) {
    const words = added[id]?.trim();
    if (!words) continue;
    const own = found.find((each) => each.heading.toLowerCase() === heading.toLowerCase());
    if (own) inside.push({ at: own.from + 1, words });
    else end.push(`## ${heading}\n\n${words}`);
  }
  for (const { at, words } of inside.sort((a, b) => b.at - a.at)) {
    let to = at;
    // The template's guide has done its job.
    while (to < lines.length && /^\s*(<!--\s*Guide:.*-->)?\s*$/.test(lines[to] ?? "")) to++;
    lines.splice(at, to - at, "", ...words.split(/\r?\n/), "");
  }
  return `${[lines.join("\n").trim(), ...end].filter(Boolean).join("\n\n")}\n`;
}

/** A change to the words of a document: these words become those, or are added to a section. */
export interface Change {
  /** The exact words it takes the place of, or null when it only adds. */
  before: string | null;
  after: string;
  /** For one that adds: the heading it goes under. */
  under: string | null;
}

/** Whether these words are in the text once, so there's no doubt which ones change. */
export const isThereOnce = (text: string, words: string) =>
  words !== "" && text.split(words).length === 2;

/** A change, and the other places that say the same thing, which have to change with it. */
export interface WholeChange extends Change {
  also?: readonly { before: string; after: string }[] | undefined;
}

/** The document with every part of a change made, or null when one of them isn't there any more. */
export const changedAll = (text: string, { also = [], ...change }: WholeChange): string | null =>
  also.reduce<string | null>(
    (now, each) => now && changed(now, { ...each, under: null }),
    changed(text, change),
  );

/** The document as it was before, or null when what the change wrote has moved on since. */
export const changedBack = (text: string, { before, after, also = [] }: WholeChange) =>
  [{ before: before ?? "", after }, ...also].reduceRight<string | null>(
    (now, each) =>
      now !== null && isThereOnce(now, each.after) ? now.split(each.after).join(each.before) : null,
    text,
  );

/** The document with one change made, or null when what it changes isn't there any more. */
export function changed(text: string, { before, after, under }: Change): string | null {
  if (before !== null) {
    return isThereOnce(text, before) ? text.split(before).join(after) : null;
  }
  const lines = text.trimEnd().split(/\r?\n/);
  const all = headings(lines);
  const at = all.findIndex((each) => each.heading === under);
  const own = all[at];
  if (!own) return `${text.trimEnd()}\n\n## ${under ?? "Changes"}\n\n${after}\n`;
  const end = all[at + 1]?.line ?? lines.length;
  let last = end;
  while (last > own.from + 1 && !lines[last - 1]?.trim()) last--;
  lines.splice(last, end - last, "", after, ...(end < lines.length ? [""] : []));
  return `${lines.join("\n").trimEnd()}\n`;
}

/** Where what isn't known yet is listed, so it travels with the document. */
export const TO_CONFIRM = "Still to confirm";

/** How many things this document says aren't known yet. */
export function notKnownIn(text: string): number {
  return sections(text).reduce((all, { heading, body }) => {
    if (heading === TO_CONFIRM) return all + body.split("\n").filter((l) => /^- /.test(l)).length;
    return all + (body.trim().startsWith(NOT_KNOWN.slice(0, -1)) ? 1 : 0);
  }, 0);
}

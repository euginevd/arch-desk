import { z } from "zod";
import { DateSchema, Line, Paragraph } from "./common.ts";

// The systems an organisation runs (docs/planners.md 2). Each one is a file in the systems/ folder
// of its rules repo, or a design signed in arch-desk. A blank is kept as null and shown as a gap,
// so nobody fills it with a guess.

export const LIFECYCLES = [
  "blueprint",
  "being built",
  "in use",
  "being retired",
  "retired",
] as const;
export type Lifecycle = (typeof LIFECYCLES)[number];

/** A system's short name in the list, such as CLM, or its file's name when it has no code yet. */
export const SystemCodeSchema = z
  .string()
  .regex(
    /^[A-Za-z][A-Za-z0-9-]{0,59}$/,
    "Use up to 60 letters, numbers and dashes, starting with a letter",
  );

export const SystemSchema = z.strictObject({
  code: SystemCodeSchema,
  name: Line,
  company: Line.nullable(),
  owner: Line.nullable(),
  lifecycle: z.enum(LIFECYCLES).nullable(),
  runsOn: Line.nullable(),
  dataClass: Line.nullable(),
  recoveryTier: Line.nullable(),
  /** Dollars a year. */
  yearlyCost: z.number().nonnegative().max(1e12).nullable(),
  /** The last day it, or what it runs on, is supported. */
  endOfLife: DateSchema.nullable(),
  /** When it's meant to go live, when it did, and when it starts to be phased out. */
  planned: DateSchema.nullable().default(null),
  live: DateSchema.nullable().default(null),
  phaseOut: DateSchema.nullable().default(null),
  /** The list's own call on it: keep, improve, replace or retire. A signed plan's comes first. */
  plan: z.enum(["keep", "improve", "replace", "retire"]).nullable().default(null),
  /** What it does, in the owner's words. */
  about: Paragraph.nullable(),
  /** The signed design it was built from, when the file names one. */
  design: z
    .string()
    .regex(/^D-\d{4,}$/, "Name the design by its id, like D-0004")
    .nullable(),
  /** The file in Git, or null for a signed design that isn't in the list yet. */
  path: z.string().min(1).nullable(),
});
export type System = z.infer<typeof SystemSchema>;

/** The blanks that go into a plan as gaps. */
export const SYSTEM_GAPS = ["owner", "yearlyCost", "endOfLife"] as const;
export type SystemGap = (typeof SYSTEM_GAPS)[number];
export const SYSTEM_GAP_LABEL: Record<SystemGap, string> = {
  owner: "No owner",
  yearlyCost: "No yearly cost",
  endOfLife: "No end-of-life date",
};

/** What's missing about a system. One that's already retired needs none of it. */
export const gapsIn = (system: System): SystemGap[] =>
  system.lifecycle === "retired" ? [] : SYSTEM_GAPS.filter((gap) => system[gap] === null);

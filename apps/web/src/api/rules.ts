/* The rules: where they come from, each version, and the ones in use. */
import { z } from "zod";
import { at, type Call } from "./client";
import { ExceptionSchema, Status } from "./decisions";

export const RuleSchema = z.object({
  id: z.string(),
  name: z.string(),
  owner: z.string(),
  type: z.enum(["principle", "standard", "pattern"]),
  strength: z.enum(["must", "should"]),
  text: z.string(),
  why: z.string(),
  passes: z.string(),
  fails: z.string(),
  /** What it means for a project. Principles have one. */
  forProject: z.string().nullable(),
  /** Its file, by folder. */
  path: z.string(),
});
export type Rule = z.infer<typeof RuleSchema>;

export const ConnectionSchema = z.object({
  repo: z.string(),
  branch: z.string(),
  /** Through the GitHub App, or from uploaded files. "none" has to be connected again. */
  access: z.enum(["app", "upload", "none"]),
  connectedBy: z.string(),
  connectedAt: z.string(),
  lastSyncedAt: z.string().nullable(),
  lastTriedAt: z.string().nullable(),
  lastProblem: z.string().nullable(),
});
export type Connection = z.infer<typeof ConnectionSchema>;

export const VersionSchema = z.object({
  number: z.number(),
  repo: z.string(),
  branch: z.string(),
  commit: z.string(),
  status: z.enum(["draft", "broken", "published", "superseded"]),
  ruleCount: z.number(),
  problems: z.array(z.string()),
  loadedBy: z.string(),
  loadedAt: z.string(),
  publishedBy: z.string().nullable(),
  publishedAt: z.string().nullable(),
});
export type Version = z.infer<typeof VersionSchema>;

export const RulesSetUpSchema = z.object({
  connection: ConnectionSchema.nullable(),
  /** Newest first. */
  versions: z.array(VersionSchema),
  inUse: z.number().nullable(),
  /** Whose GitHub account the app is in, once there is one. Connecting again reuses it. */
  gitHubAccount: z.string().nullish(),
});
/** Only GitHub's own pages. This is where the browser goes next. */
const gitHubPage = z.string().startsWith("https://github.com/");
/** What's left to do on GitHub before a repo can be connected. */
export type NextStep = z.infer<typeof NextStepSchema>;
export const NextStepSchema = z.discriminatedUnion("step", [
  /** Which repo, of those the app was given. `url` is where to give it others. */
  z.object({
    step: z.literal("choose"),
    repos: z.array(z.object({ name: z.string(), branch: z.string() })),
    url: gitHubPage,
  }),
  z.object({ step: z.literal("install"), url: gitHubPage }),
  z.object({ step: z.literal("create"), url: gitHubPage, manifest: z.string() }),
]);

/** A file to upload, with the folders it was in. */
export interface Upload {
  path: string;
  file: File;
}

/** A blueprint or the roadmap, to read in the library. */
export const LibraryPageSchema = z.object({
  id: z.string(),
  kind: z.enum(["blueprint", "roadmap", "capabilities"]),
  name: z.string(),
  about: z.string(),
  text: z.string(),
  path: z.string(),
  /** The file in Git. Null when it was uploaded. */
  link: z.url({ protocol: /^https?$/ }).nullable(),
});
export type LibraryPage = z.infer<typeof LibraryPageSchema>;

const LoadedSchema = z.object({ isNew: z.boolean(), version: VersionSchema });

export type RulesSetUp = z.infer<typeof RulesSetUpSchema>;

export const ChangesSchema = z.object({
  /** The version in use it's compared with, or null when none is. */
  from: z.number().nullable(),
  to: z.number(),
  added: z.array(RuleSchema),
  changed: z.array(z.object({ before: RuleSchema, after: RuleSchema })),
  removed: z.array(RuleSchema),
});
export type Changes = z.infer<typeof ChangesSchema>;

/** How reviews went against one rule. Each review counts once. */
const CoverageSchema = z.object({
  /** Reviews whose reviewers were given it. The next four add up to it. */
  supplied: z.number(),
  compliant: z.number(),
  nonCompliant: z.number(),
  unclear: z.number(),
  notAssessed: z.number(),
  findingsThisMonth: z.number(),
  findings: z.number(),
  /** Designs those findings are in. */
  designs: z.number(),
});
export type Coverage = z.infer<typeof CoverageSchema>;

/** Who has an exception to a rule, the first to end first. Null for someone who can't read them. */
const RuleExceptions = z
  .array(
    ExceptionSchema.pick({
      id: true,
      designName: true,
      team: true,
      riskOwner: true,
      endsOn: true,
      state: true,
      daysLeft: true,
    }),
  )
  .nullable();

const web = z.url({ protocol: /^https?$/ });

const RuleRowSchema = RuleSchema.pick({
  id: true,
  name: true,
  owner: true,
  type: true,
  strength: true,
  text: true,
}).extend({ coverage: CoverageSchema, exceptions: RuleExceptions });
export type RuleRow = z.infer<typeof RuleRowSchema>;

export const StandardsSchema = z.object({
  repo: z.string().nullable(),
  branch: z.string().nullable(),
  repoLink: web.nullable(),
  /** The last sync that worked, the last one started, and why that one failed if it did. */
  lastSyncedAt: z.string().nullable(),
  lastTriedAt: z.string().nullable(),
  lastProblem: z.string().nullable(),
  inUse: z
    .object({
      number: z.number(),
      commit: z.string(),
      /** Null when they were uploaded. */
      commitLink: web.nullable(),
      publishedBy: z.string().nullable(),
      publishedAt: z.string().nullable(),
    })
    .nullable(),
  /** A newer version that isn't in use. The counts are null when it has problems. */
  waiting: z
    .object({
      number: z.number(),
      status: z.string(),
      loadedBy: z.string(),
      loadedAt: z.string(),
      problems: z.number(),
      added: z.number().nullable(),
      changed: z.number().nullable(),
      removed: z.number().nullable(),
    })
    .nullable(),
  rules: z.array(RuleRowSchema),
});
export type Standards = z.infer<typeof StandardsSchema>;

export const OneRuleSchema = RuleSchema.extend({
  version: z.number().nullable(),
  /** The file in Git, as it was when this version loaded. Null when it was uploaded. */
  link: web.nullable(),
  coverage: CoverageSchema,
  exceptions: RuleExceptions,
  /** The records it was found in, newest first. Null for someone who can't read decisions. */
  findings: z
    .array(
      z.object({
        finding: z.string(),
        level: z.string(),
        status: z.string(),
        decision: z.object({ id: z.string(), status: Status, at: z.string() }),
        design: z.object({ name: z.string(), version: z.number() }),
        standards: z.number(),
      }),
    )
    .nullable(),
  /** Null for someone who can't open designs. */
  openReviews: z
    .array(
      z.object({
        id: z.string(),
        status: z.string(),
        design: z.object({ id: z.string(), name: z.string(), version: z.number() }),
        broken: z.boolean(),
      }),
    )
    .nullable(),
});
export type OneRule = z.infer<typeof OneRuleSchema>;

export function createRules(call: Call) {
  return {
    standards: async () => StandardsSchema.parse(await call("/standards")),
    /** The blueprints and the roadmap that came with the rules in use. */
    pages: async () => z.array(LibraryPageSchema).parse(await call("/library")),
    rule: async (id: string) => OneRuleSchema.parse(await call(at("/standards", id))),

    setUp: async () => RulesSetUpSchema.parse(await call("/rules")),
    connect: async (repo: string, branch: string) =>
      ConnectionSchema.parse(
        await call("/rules/connection", { method: "PUT", json: { repo, branch } }),
      ),
    /** Stops reading the repo. What was loaded stays, and so does the GitHub App. */
    disconnect: async () => {
      await call("/rules/connection", { method: "DELETE" });
    },
    /** Loads the newest commit. `isNew` is false when it was loaded already. */
    sync: async () => LoadedSchema.parse(await call("/rules/sync", { method: "POST" })),
    /** What's left to do on GitHub. `account` is a company's, when it isn't their own. */
    gitHub: async (account?: string) =>
      NextStepSchema.parse(await call("/rules/github", { method: "POST", json: { account } })),
    /** Hands over what GitHub sent back once the app was made. Answers where to pick the repo. */
    gitHubMade: async (code: string, state: string) =>
      z
        .object({ url: gitHubPage })
        .parse(await call("/rules/github/app", { method: "POST", json: { code, state } })),
    /** Loads files from this computer as the next version, in place of what was there. */
    async upload(files: readonly Upload[]) {
      const form = new FormData();
      for (const { path, file } of files) {
        form.append("files", file);
        form.append("path", path);
      }
      return LoadedSchema.parse(await call("/rules/upload", { method: "POST", body: form }));
    },
    changes: async (version: number) =>
      ChangesSchema.parse(await call(at("/rules/versions", String(version), "changes"))),
    publish: async (version: number) => {
      await call(at("/rules/versions", String(version), "publish"), { method: "POST" });
    },
  };
}
export type RulesApi = ReturnType<typeof createRules>;

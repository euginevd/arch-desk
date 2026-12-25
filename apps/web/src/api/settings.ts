/* Settings: the workspace, its teams, its people and the audit log. */
import { z } from "zod";
import { at, type Call } from "./client";

export const TeamSchema = z.object({
  id: z.string(),
  name: z.string(),
  does: z.string(),
  /** What isn't built yet, if anything. */
  note: z.string().nullable(),
  agents: z.array(z.object({ name: z.string(), does: z.string(), planned: z.boolean() })),
  /** Switched on. It says nothing about being ready. */
  on: z.boolean(),
  built: z.object({ got: z.number(), of: z.number() }),
  evaluated: z.object({ got: z.number(), of: z.number() }),
  /** Its work that's waiting or running now. */
  active: z.number(),
});
export type Team = z.infer<typeof TeamSchema>;

export const PersonSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string(),
  roles: z.array(z.string()),
  /** The ids of the project teams they're on. */
  teams: z.array(z.string()),
  /** Whether they can sign in yet. */
  joined: z.boolean(),
  /** Their roles come from their work login. Else, an administrator set them here. */
  workLogin: z.boolean(),
  /** The last time they signed in or did anything, or null. */
  lastActive: z.string().nullable(),
  /** Not active for 90 days. */
  away: z.boolean(),
});
export type Person = z.infer<typeof PersonSchema>;

const ProjectTeamSchema = z.object({ id: z.string(), name: z.string() });
export type ProjectTeam = z.infer<typeof ProjectTeamSchema>;

export const PeopleSchema = z.object({
  people: z.array(PersonSchema),
  teams: z.array(ProjectTeamSchema),
  roles: z.array(z.object({ id: z.string(), name: z.string(), does: z.string() })),
});
export type People = z.infer<typeof PeopleSchema>;

/** How long designs are kept. */
export const RetentionSchema = z.object({
  /** The fewest and the most days there can be. */
  least: z.number(),
  most: z.number(),
  /** Null keeps every design for good. */
  days: z.number().nullable(),
  /** How many versions would lose their words now, for the days asked about. */
  due: z.number(),
});
export type Retention = z.infer<typeof RetentionSchema>;

/** A one-time sign-in link's token, shown once. */
const LinkSchema = z.object({ token: z.string(), expiresAt: z.string() });
export type Link = z.infer<typeof LinkSchema>;

export const AuditPageSchema = z.object({
  entries: z.array(
    z.object({
      id: z.number(),
      at: z.string(),
      /** Nobody, when arch-desk did it by itself. */
      by: z.string().nullable(),
      action: z.string(),
      what: z.string(),
      /** What it's about, when this person can open it. */
      record: z
        .object({ kind: z.enum(["decision", "exception", "design"]), id: z.string() })
        .nullish(),
    }),
  ),
  /** Ask for the page before this one. */
  next: z.number().nullable(),
});
export type AuditPage = z.infer<typeof AuditPageSchema>;

export const AuditFiltersSchema = z.object({
  kinds: z.array(
    z.object({ id: z.enum(["work", "rules", "settings", "sign-ins"]), count: z.number() }),
  ),
  people: z.array(z.object({ id: z.string(), name: z.string() })),
});
export type AuditFilters = z.infer<typeof AuditFiltersSchema>;
export type AuditKind = AuditFilters["kinds"][number]["id"];
export interface AuditFilter {
  kind?: AuditKind | undefined;
  /** A person's id. */
  by?: string | undefined;
  q?: string | undefined;
}
const auditQuery = (filter: AuditFilter & { before?: string | undefined }) => {
  const query = new URLSearchParams(
    Object.entries(filter).filter((each): each is [string, string] => Boolean(each[1])),
  ).toString();
  return query ? `?${query}` : "";
};
/** The file with every entry the filter finds. */
export const auditExport = (filter: AuditFilter) => `/api/work/audit/export${auditQuery(filter)}`;

/** How this server is set up, and what has happened on it. */
export const SecuritySchema = z.object({
  demo: z.boolean(),
  signIn: z.enum(["demo", "passkey", "work-login"]),
  failed: z.object({ day: z.number(), week: z.number() }),
  sessionHours: z.number(),
  signMinutes: z.number(),
  sealed: z.boolean(),
  https: z.boolean(),
  keepDays: z.number().nullable(),
  budget: z.object({ monthlyUsd: z.number().nullable(), spentUsd: z.number() }),
  provider: z.object({
    waiting: z.boolean(),
    confirmed: z.boolean(),
    writingHelp: z.string().nullable().default(null),
  }),
  tools: z.object({ architects: z.number(), assistant: z.number() }),
  planted: z.object({ met: z.number(), followed: z.number() }).nullable(),
  reviewsAnHour: z.object({ each: z.number(), all: z.number() }),
});
export type Security = z.infer<typeof SecuritySchema>;

export interface Access {
  roles: string[];
  teams: string[];
}

const CopyPromptSchema = z.object({ copyPrompt: z.boolean() });

const DemoTestsSchema = z.object({ onPlan: z.boolean(), ready: z.boolean() });

export function createSettings(call: Call) {
  const teams = z.array(TeamSchema);
  return {
    /** What a demo's test runs use, and whether a Claude plan is there to use. */
    demoTests: async () => DemoTestsSchema.parse(await call("/settings/demo/tests")),
    setDemoTests: async (onPlan: boolean) =>
      DemoTestsSchema.parse(
        await call("/settings/demo/tests", { method: "PUT", json: { onPlan } }),
      ),
    /** Clears everything in a demo. */
    resetDemo: async () => {
      await call("/settings/demo/reset", { method: "POST", json: { confirm: "reset" } });
    },
    rename: async (name: string) => {
      await call("/settings/workspace", { method: "PUT", json: { name } });
    },
    setLogo: async (picture: Blob) => {
      await call("/settings/workspace/logo", { method: "PUT", body: picture });
    },
    removeLogo: async () => {
      await call("/settings/workspace/logo", { method: "DELETE" });
    },

    /** With days, `due` is how many would go if that were the limit. */
    retention: async (days?: number) =>
      RetentionSchema.parse(
        await call(`/settings/retention${days === undefined ? "" : `?days=${String(days)}`}`),
      ),
    keepFor: async (days: number | null) =>
      RetentionSchema.parse(await call("/settings/retention", { method: "PUT", json: { days } })),

    teams: async () => teams.parse(await call("/settings/teams")),
    switchTeam: async (id: string, on: boolean) =>
      teams.parse(await call(at("/settings/teams", id), { method: "PUT", json: { on } })),

    /** Whether people can copy a template's prompt into another AI tool. */
    copyPrompt: async () => CopyPromptSchema.parse(await call("/settings/templates")),
    letCopyPrompt: async (copyPrompt: boolean) =>
      CopyPromptSchema.parse(
        await call("/settings/templates", { method: "PUT", json: { copyPrompt } }),
      ),

    people: async () => PeopleSchema.parse(await call("/settings/people")),
    addPerson: async (person: Access & { name: string; email: string }) =>
      LinkSchema.extend({ person: PersonSchema }).parse(
        await call("/settings/people", { method: "POST", json: person }),
      ),
    changePerson: async (id: string, access: Access) =>
      PersonSchema.parse(await call(at("/settings/people", id), { method: "PUT", json: access })),
    removePerson: async (id: string) => {
      await call(at("/settings/people", id), { method: "DELETE" });
    },
    newLink: async (id: string) =>
      LinkSchema.parse(await call(at("/settings/people", id, "link"), { method: "POST" })),
    addProjectTeam: async (name: string) =>
      ProjectTeamSchema.parse(
        await call("/settings/project-teams", { method: "POST", json: { name } }),
      ),

    security: async () => SecuritySchema.parse(await call("/security")),

    audit: async (before: number | null = null, filter: AuditFilter = {}) =>
      AuditPageSchema.parse(
        await call(`/audit${auditQuery({ ...filter, before: before?.toString() })}`),
      ),
    auditFilters: async () => AuditFiltersSchema.parse(await call("/audit/filters")),
  };
}
export type SettingsApi = ReturnType<typeof createSettings>;

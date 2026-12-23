/* Settings: the workspace, its teams, its people and the audit log. */
import { z } from "zod";
import { at, type Call } from "./client";

export const TeamSchema = z.object({
  id: z.string(),
  name: z.string(),
  does: z.string(),
  /** What isn't built yet, if anything. */
  note: z.string().nullable(),
  agents: z.array(z.object({ name: z.string(), does: z.string() })),
  /** Architecture Team can't be switched off. */
  always: z.boolean(),
  on: z.boolean(),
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
    }),
  ),
  /** Ask for the page before this one. */
  next: z.number().nullable(),
});
export type AuditPage = z.infer<typeof AuditPageSchema>;

export interface Access {
  roles: string[];
  teams: string[];
}

export function createSettings(call: Call) {
  const teams = z.array(TeamSchema);
  return {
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

    audit: async (before: number | null = null) =>
      AuditPageSchema.parse(
        await call(`/audit${before === null ? "" : `?before=${String(before)}`}`),
      ),
  };
}
export type SettingsApi = ReturnType<typeof createSettings>;

/* Settings: the workspace, its teams, its people and the audit log. */
import { z } from "zod";
import { at, type Call } from "./client";

export const FeatureSchema = z.object({
  id: z.string(),
  name: z.string(),
  does: z.string(),
  /** The phase of delivery it belongs to. The last two aren't phases. */
  group: z.enum([
    ...([
      "initiate",
      "business-case",
      "mobilise",
      "design",
      "build",
      "transition",
      "operate",
    ] as const),
    ...(["every-phase", "ai-and-testing"] as const),
  ]),
  on: z.boolean(),
  /** Fixed in the install's settings file, so nobody can change it here. */
  locked: z.boolean(),
  /** Its phase is off, so this is off too, whatever its own switch says. */
  phaseOff: z.boolean(),
  /** One it can't work without is off: that one's name. */
  waitsFor: z.string().nullable(),
  /** Why it can't be switched on yet. */
  cant: z.string().nullable(),
  /** For a team. Being on says nothing about being ready. */
  team: z
    .object({
      note: z.string().nullable(),
      agents: z.array(z.object({ name: z.string(), does: z.string(), planned: z.boolean() })),
      built: z.object({ got: z.number(), of: z.number() }),
      evaluated: z.object({ got: z.number(), of: z.number() }),
      /** Its work that's waiting or running now. */
      active: z.number(),
    })
    .nullable(),
});
export type Feature = z.infer<typeof FeatureSchema>;
export type Team = NonNullable<Feature["team"]>;
export const FeaturesSchema = z.object({
  /** The phases with something to switch, in order. Each has a switch over all its features. */
  phases: z.array(z.object({ id: FeatureSchema.shape.group, name: z.string(), on: z.boolean() })),
  features: z.array(FeatureSchema),
});
export type Features = z.infer<typeof FeaturesSchema>;
export type Phase = Features["phases"][number];

export const PersonSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string(),
  roles: z.array(z.string()),
  /** What they specialise in as a reviewer, such as security. */
  specialties: z.array(z.string()).default([]),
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
/** With who gets its designs first, by id. */
const ReviewedTeamSchema = ProjectTeamSchema.extend({ reviewer: z.string().nullable() });
export type ReviewedTeam = z.infer<typeof ReviewedTeamSchema>;

export const PeopleSchema = z.object({
  people: z.array(PersonSchema),
  teams: z.array(ReviewedTeamSchema),
  roles: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      does: z.string(),
    }),
  ),
  /** Single sign-on is on, and whose passkey is the backup. */
  sso: z.object({ backup: z.string().nullable() }).optional(),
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

/** The newest emails about designs and requests, for an admin. */
export const EmailsSchema = z.object({
  /** Why nothing leaves this server, or null when it does. */
  unsent: z.enum(["demo", "no-server"]).nullable(),
  /** Every email goes here instead. */
  onlyTo: z.string().nullable(),
  emails: z.array(
    z.object({
      id: z.string(),
      to: z.object({ name: z.string(), email: z.string() }),
      kind: z.enum([
        ...(["to-decide", "handed-over", "changes", "decided", "message"] as const),
        "condition-due",
        "exception-due",
        "request-sent",
        "request-message",
        "request-decided",
        "request-joined",
        "request-withdrawn",
        "case-ready",
        "case-sent",
        "case-returned",
        "case-signed",
        ...(["project-ready", "design-ready", "build-ready", "build-changed"] as const),
        ...(["build-answered", "results-ready", "went-live", "benefits-due"] as const),
      ]),
      /** The design's id, or the request's. An admin sees neither, so never its name. */
      design: z.string(),
      at: z.string(),
      status: z.enum(["waiting", "sent", "not-sent", "failed"]),
      why: z.enum(["demo", "no-server", "switched-off", "no-access"]).nullable(),
      /** Its words, only in a demo. */
      letter: z.object({ subject: z.string(), text: z.string() }).nullable(),
    }),
  ),
});
export type Emails = z.infer<typeof EmailsSchema>;
export type Email = Emails["emails"][number];

export interface Access {
  roles: string[];
  teams: string[];
  specialties?: string[];
}

export function createSettings(call: Call) {
  return {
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

    /** Where the organisation keeps its own list of AI systems, or null. */
    aiInventory: async () =>
      z.object({ url: z.string().nullable() }).parse(await call("/settings/ai-inventory")).url,
    linkAiInventory: async (url: string | null) => {
      await call("/settings/ai-inventory", { method: "PUT", json: { url } });
    },

    /** With days, `due` is how many would go if that were the limit. */
    retention: async (days?: number) =>
      RetentionSchema.parse(
        await call(`/settings/retention${days === undefined ? "" : `?days=${String(days)}`}`),
      ),
    keepFor: async (days: number | null) =>
      RetentionSchema.parse(await call("/settings/retention", { method: "PUT", json: { days } })),

    features: async () => FeaturesSchema.parse(await call("/settings/features")),
    /** A feature or a whole phase, by its id. */
    switchFeature: async (id: string, on: boolean) =>
      FeaturesSchema.parse(
        await call(at("/settings/features", id), { method: "PUT", json: { on } }),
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
    setReviewer: async (team: string, reviewer: string | null) => {
      await call(at("/settings/project-teams", team, "reviewer"), {
        method: "PUT",
        json: { reviewer },
      });
    },

    emails: async () => EmailsSchema.parse(await call("/settings/emails")),
    security: async () => SecuritySchema.parse(await call("/security")),

    audit: async (before: number | null = null, filter: AuditFilter = {}) =>
      AuditPageSchema.parse(
        await call(`/audit${auditQuery({ ...filter, before: before?.toString() })}`),
      ),
    auditFilters: async () => AuditFiltersSchema.parse(await call("/audit/filters")),
  };
}
export type SettingsApi = ReturnType<typeof createSettings>;

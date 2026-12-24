import { createHash } from "node:crypto";
import { bodyLimit } from "hono/body-limit";
import { z } from "zod";
import { auditRecords } from "./audit-records.ts";
import { auditAll, type AuditFilter, auditFilters, auditKinds, auditPage } from "./audit-words.ts";
import { FEATURES, setFeature } from "./catalogue.ts";
import type { Db } from "./db.ts";
import { spend } from "./limits.ts";
import { people, PeopleRefused } from "./people.ts";
import { KEEP_DAYS, retention } from "./retention.ts";
import { csvCell } from "./register.ts";
import { products } from "./products.ts";
import { ROLE_WORDS, ROLES } from "./roles.ts";
import { fresh, json, check, type On, stale, type WorkContext } from "./work.ts";

// Settings: the workspace's name and logo, its teams, its people and the audit log. The sections
// for the AI model and the rules connection have their own files.

const LOGO_BYTES = 256 * 1024;
export const settingsLimit = bodyLimit({
  maxSize: LOGO_BYTES,
  onError: (c) => c.json({ error: "That's too big. A logo can be 256 KB at most." }, 413),
});

const NameSchema = z.strictObject({ name: z.string().trim().min(1, "Give a name.").max(60) });
const KeepSchema = z.strictObject({
  /** Days, or null to keep every design for good. */
  days: z
    .number()
    .int()
    .min(KEEP_DAYS.least, `Give ${String(KEEP_DAYS.least)} days or more.`)
    .max(KEEP_DAYS.most, `Give ${String(KEEP_DAYS.most)} days at most.`)
    .nullable(),
});
/** The most entries one file holds. */
const AUDIT_EXPORT = 20_000;
const AuditSchema = z.object({
  kind: z.enum(auditKinds).optional(),
  by: z.string().max(100).optional(),
  q: z.string().max(200).optional(),
});
const SwitchSchema = z.strictObject({ on: z.boolean() });
const AccessSchema = z.strictObject({
  roles: z
    .array(z.enum(ROLES))
    .min(1, "Pick at least one role.")
    .transform((roles) => [...new Set(roles)]),
  teams: z
    .array(z.string().max(60))
    .max(50)
    .default([])
    .transform((teams) => [...new Set(teams)]),
});
const PersonSchema = AccessSchema.extend({
  name: z.string().trim().min(1, "Give their name.").max(100),
  email: z.string().trim().toLowerCase().max(200).pipe(z.email("Give their work email.")),
});

/**
 * What kind of picture this is, by its first bytes. The name and type the browser sent count for
 * nothing. An SVG can carry scripts, so it isn't one of them.
 */
export function pictureType(bytes: Uint8Array): string | null {
  const has = (at: number, ...want: number[]) => want.every((byte, i) => bytes[at + i] === byte);
  if (has(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png";
  if (has(0, 0xff, 0xd8, 0xff)) return "image/jpeg";
  // "RIFF", four bytes of length, then "WEBP".
  if (has(0, 0x52, 0x49, 0x46, 0x46) && has(8, 0x57, 0x45, 0x42, 0x50)) return "image/webp";
  return null;
}

export function settingsRoutes(on: On, db: Db) {
  const who = people(db);
  const keeps = retention(db);
  const org = (c: WorkContext) => c.get("worker").orgId;
  const actor = (c: WorkContext) => c.get("worker").id;
  const audit = (tx: Db, c: WorkContext, action: string, detail: Record<string, unknown>) =>
    tx.query(
      "INSERT INTO audit_log (actor_id, org_id, action, detail) VALUES ($1, $2, $3, $4::jsonb)",
      [actor(c), org(c), action, JSON.stringify(detail)],
    );

  // ---- Workspace. Its name and logo are in /me, for everyone.
  on("PUT", "/settings/workspace", "workspace.manage", async (c) => {
    const { name } = check(NameSchema, await json(c));
    await db.transaction(async (tx) => {
      const { rows } = await tx.query<{ name: string }>(
        "SELECT name FROM organisations WHERE id = $1 FOR UPDATE",
        [org(c)],
      );
      await tx.query(
        "UPDATE organisations SET name = $2, named_at = coalesce(named_at, now()) WHERE id = $1",
        [org(c), name],
      );
      if (rows[0]?.name === name) return;
      await audit(tx, c, "workspace.name", { from: rows[0]?.name, to: name });
    });
    return c.json({ name });
  });

  on("PUT", "/settings/workspace/logo", "workspace.manage", async (c) => {
    await spend(db, "uploads", actor(c));
    const bytes = new Uint8Array(await c.req.arrayBuffer());
    const type = pictureType(bytes);
    if (!type) return c.json({ error: "Send a PNG, JPEG or WebP picture." }, 400);
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    await db.transaction(async (tx) => {
      await tx.query(
        `INSERT INTO workspace_logos (org_id, type, bytes, sha256, set_by)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (org_id) DO UPDATE
           SET type = EXCLUDED.type, bytes = EXCLUDED.bytes, sha256 = EXCLUDED.sha256,
               set_by = EXCLUDED.set_by, set_at = now()`,
        [org(c), type, bytes, sha256, actor(c)],
      );
      await audit(tx, c, "workspace.logo", { sha256 });
    });
    return c.body(null, 204);
  });

  on("DELETE", "/settings/workspace/logo", "workspace.manage", async (c) => {
    await db.transaction(async (tx) => {
      const { rows } = await tx.query(
        "DELETE FROM workspace_logos WHERE org_id = $1 RETURNING org_id",
        [org(c)],
      );
      if (rows.length) await audit(tx, c, "workspace.logo.remove", {});
    });
    return c.body(null, 204);
  });

  // Whether Home offers the template's prompt to copy into another AI tool.
  on("GET", "/settings/templates", "workspace.manage", async (c) => {
    const { rows } = await db.query<{ copy_prompt: boolean }>(
      "SELECT copy_prompt FROM organisations WHERE id = $1",
      [org(c)],
    );
    return c.json({ copyPrompt: rows[0]?.copy_prompt ?? true });
  });

  on("PUT", "/settings/templates", "workspace.manage", async (c) => {
    const { copyPrompt } = check(z.strictObject({ copyPrompt: z.boolean() }), await json(c));
    await db.transaction(async (tx) => {
      const { rows } = await tx.query(
        "UPDATE organisations SET copy_prompt = $2 WHERE id = $1 AND copy_prompt <> $2 RETURNING id",
        [org(c), copyPrompt],
      );
      if (rows.length) await audit(tx, c, "templates.copy-prompt", { on: copyPrompt });
    });
    return c.json({ copyPrompt });
  });

  // How long designs are kept. Deleting can't be undone, so changing it needs a recent sign-in.
  on("GET", "/settings/retention", "workspace.manage", async (c) => {
    const asked = Number(c.req.query("days"));
    const asIf = KeepSchema.safeParse({ days: asked }).success ? asked : undefined;
    return c.json({ ...KEEP_DAYS, ...(await keeps.get(org(c), asIf)) });
  });

  on("PUT", "/settings/retention", "workspace.manage", async (c) => {
    if (!fresh(c)) return stale(c);
    const { days } = check(KeepSchema, await json(c));
    await keeps.set(org(c), days, actor(c));
    return c.json({ ...KEEP_DAYS, ...(await keeps.get(org(c))) });
  });

  on("GET", "/workspace/logo", "own.workspace", async (c) => {
    const { rows } = await db.query<{ type: string; bytes: Uint8Array }>(
      "SELECT type, bytes FROM workspace_logos WHERE org_id = $1",
      [org(c)],
    );
    const logo = rows[0];
    if (!logo) return c.json({ error: "There's no logo." }, 404);
    c.header("Content-Type", logo.type);
    // It's only ever a picture, even when it's opened by itself.
    c.header("Content-Security-Policy", "default-src 'none'; sandbox");
    return c.body(new Uint8Array(logo.bytes));
  });

  // ---- Teams and agents
  const teams = (c: WorkContext) => products(db, org(c));
  on("GET", "/settings/teams", "teams.manage", async (c) => c.json(await teams(c)));

  on("PUT", "/settings/teams/:team", "teams.manage", async (c) => {
    const feature = FEATURES.find((each) => each === c.req.param("team"));
    if (!feature) return c.json({ error: "No such product." }, 404);
    const body = check(SwitchSchema, await json(c));
    if (!body.on && !(await teams(c)).some((each) => each.on && each.id !== feature)) {
      return c.json({ error: "One product has to stay on. Turn on another one first." }, 409);
    }
    // With the team off nobody could stop a test that's running, so it has to end first.
    if (feature === "assurance-team" && !body.on) {
      const { rows } = await db.query(
        "SELECT 1 FROM reviews WHERE org_id = $1 AND status IN ('queued', 'running') LIMIT 1",
        [org(c)],
      );
      if (rows.length) {
        const error =
          "A go-live review is running. Wait for it, or ask a named architect to stop it.";
        return c.json({ error }, 409);
      }
    }
    await setFeature(db, { orgId: org(c), feature, on: body.on, byId: actor(c) });
    return c.json(await teams(c));
  });

  // ---- People and roles. Each change needs a recent sign-in, because it can hand out any role.
  const change = (
    method: "POST" | "PUT" | "DELETE",
    path: string,
    work: (c: WorkContext) => Promise<Response>,
  ) => {
    on(method, path, "people.manage", async (c) => {
      if (!fresh(c)) return stale(c);
      try {
        return await work(c);
      } catch (error) {
        if (!(error instanceof PeopleRefused)) throw error;
        const missing = error.reason === "missing" || error.reason === "no-team";
        return c.json({ error: error.message, reason: error.reason }, missing ? 404 : 409);
      }
    });
  };
  const id = (c: WorkContext) => c.req.param("id") ?? "";

  on("GET", "/settings/people", "people.manage", async (c) =>
    c.json({
      people: await who.list(org(c)),
      teams: await who.teams(org(c)),
      roles: ROLES.map((role) => ({ id: role, ...ROLE_WORDS[role] })),
    }),
  );
  change("POST", "/settings/people", async (c) =>
    c.json(await who.add(org(c), check(PersonSchema, await json(c)), actor(c)), 201),
  );
  change("PUT", "/settings/people/:id", async (c) =>
    c.json(await who.change(org(c), id(c), check(AccessSchema, await json(c)), actor(c))),
  );
  change("DELETE", "/settings/people/:id", async (c) => {
    await who.remove(org(c), id(c), actor(c));
    return c.body(null, 204);
  });
  change("POST", "/settings/people/:id/link", async (c) =>
    c.json(await who.newLink(org(c), id(c), actor(c)), 201),
  );
  change("POST", "/settings/project-teams", async (c) => {
    const { name } = check(NameSchema, await json(c));
    return c.json(await who.addTeam(org(c), name, actor(c)), 201);
  });

  // ---- Audit log: newest first, a page at a time. Nothing changes an entry, here or anywhere.
  const filterOf = (c: WorkContext): AuditFilter => {
    const { kind, by, q } = check(AuditSchema, c.req.query());
    return { kind, by, words: q };
  };
  on("GET", "/audit", "audit.read", async (c) => {
    const before = Number(c.req.query("before"));
    const from = Number.isInteger(before) && before > 0 ? before : null;
    const { entries, next } = await auditPage(db, org(c), from, [], filterOf(c));
    const records = await auditRecords(
      db,
      c.get("worker"),
      entries.map((each) => each.id),
    );
    return c.json({
      entries: entries.map((each) => ({ ...each, record: records.get(each.id) ?? null })),
      next,
    });
  });
  on("GET", "/audit/filters", "audit.read", async (c) => c.json(await auditFilters(db, org(c))));

  // The same filters, as a file for a spreadsheet. A name or a label can say anything, so csvCell
  // stops a cell from running as a formula.
  on("GET", "/audit/export", "audit.read", async (c) => {
    const { entries, more } = await auditAll(db, org(c), filterOf(c), AUDIT_EXPORT);
    const rows = [
      ["when", "who", "what", "action", "id"],
      ...entries.map(({ at, by, what, action, id: entry }) => [
        ...[at, by ?? "arch-desk", what, action, String(entry)],
      ]),
      ...(more
        ? [["", "", `Only the newest ${String(AUDIT_EXPORT)} entries are here.`, "", ""]]
        : []),
    ];
    c.header("Content-Type", "text/csv; charset=utf-8");
    c.header("Content-Disposition", 'attachment; filename="audit-log.csv"');
    return c.body(rows.map((row) => `${row.map(csvCell).join(",")}\r\n`).join(""));
  });
}

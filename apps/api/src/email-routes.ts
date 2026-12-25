import { z } from "zod";
import type { Config } from "./config.ts";
import type { Db } from "./db.ts";
import { unsent } from "./mail.ts";
import { sentEmails } from "./send-emails.ts";
import { check, json, type On } from "./work.ts";

// Email: the list an admin sees, and each person's own switch.

/** Where the web app is, for a link in an email. */
export const originOf = (config: Pick<Config, "WEB_ORIGINS">) => config.WEB_ORIGINS[0] ?? "";

export function emailRoutes(on: On, db: Db, config: Config) {
  on("GET", "/settings/emails", "workspace.manage", async (c) => {
    const demo = config.LOCAL_SIGN_IN;
    const list = await sentEmails(db, c.get("worker").orgId, { demo, origin: originOf(config) });
    return c.json({
      /** Why nothing leaves this server, or null when it does. */
      unsent: unsent(config),
      onlyTo: config.MAIL_ONLY_TO ?? null,
      emails: list,
    });
  });

  on("PUT", "/own/emails", "own.emails", async (c) => {
    const { on: wanted } = check(z.strictObject({ on: z.boolean() }), await json(c));
    await db.query("UPDATE people SET emails = $2 WHERE id = $1", [c.get("worker").id, wanted]);
    return c.body(null, 204);
  });
}

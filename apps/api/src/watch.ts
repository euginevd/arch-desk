import { checkAlerts } from "./alerts.ts";
import type { Db } from "./db.ts";
import { failureOf, type Log } from "./log.ts";
import type { Mail, Unsent } from "./mail.ts";
import {
  forgetOldEmails,
  remindOfBenefits,
  remindOfConditions,
  remindOfExceptions,
  sendWaiting,
} from "./send-emails.ts";
import { forgetOldFailures } from "./sign-in-failures.ts";
import { beat } from "./uptime.ts";

// What the server does by itself while it runs: says it's up, checks for alerts, and sends email. With two
// servers both do it, and each part is safe for that.

/** Twice a minute, so a late timer never misses a whole one. */
const BEAT_MS = 30_000;
const CHECK_MS = 60_000;
const SEND_MS = 15_000;
/** A condition is due on a day, so once an hour is enough. */
const REMIND_MS = 3_600_000;

/** Checks every organisation. One that can't be checked doesn't stop the rest. */
export async function checkAll(db: Db, log: Log): Promise<void> {
  const { rows } = await db.query<{ id: string }>("SELECT id FROM organisations ORDER BY id");
  for (const { id } of rows) {
    await checkAlerts(db, id, log).catch((error: unknown) => {
      log("alerts-unchecked", { org: id, ...failureOf(error) });
    });
  }
  await forgetOldFailures(db);
}

/** How email leaves this server, or why it doesn't, and where its links go. */
export interface Post {
  mail: Mail | Unsent;
  origin: string;
}

/** Starts watching. What comes back stops it, once a check that's running has ended. */
export function startWatch(db: Db, log: Log, post: Post): () => Promise<void> {
  /** Every so often, and never twice at once. */
  const every = (ms: number, event: string, work: () => Promise<void>) => {
    let running: Promise<void> | null = null;
    const go = () => {
      running ??= work()
        .catch((error: unknown) => {
          log(event, failureOf(error));
        })
        .finally(() => {
          running = null;
        });
    };
    go();
    const timer = setInterval(go, ms);
    return async () => {
      clearInterval(timer);
      await running;
    };
  };
  const stops = [
    every(BEAT_MS, "heartbeat-failed", () => beat(db, "server")),
    every(CHECK_MS, "alerts-unchecked", () => checkAll(db, log)),
    every(SEND_MS, "emails-unsent", () => sendWaiting(db, post.mail, post.origin, log)),
    every(REMIND_MS, "conditions-unchecked", async () => {
      await remindOfConditions(db);
      await remindOfExceptions(db);
      await remindOfBenefits(db);
      await forgetOldEmails(db);
    }),
  ];
  return async () => {
    await Promise.all(stops.map((stop) => stop()));
  };
}

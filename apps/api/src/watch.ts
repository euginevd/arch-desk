import { checkAlerts } from "./alerts.ts";
import type { Db } from "./db.ts";
import { failureOf, type Log } from "./log.ts";
import { forgetOldFailures } from "./sign-in-failures.ts";
import { beat } from "./uptime.ts";

// What the server does by itself while it runs: says it's up, and checks for alerts. With two
// servers both do it, and each part is safe for that.

/** Twice a minute, so a late timer never misses a whole one. */
const BEAT_MS = 30_000;
const CHECK_MS = 60_000;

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

/** Starts watching. What comes back stops it, once a check that's running has ended. */
export function startWatch(db: Db, log: Log): () => Promise<void> {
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
  ];
  return async () => {
    await Promise.all(stops.map((stop) => stop()));
  };
}

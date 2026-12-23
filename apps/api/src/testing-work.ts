import { createApp } from "./app.ts";
import { WORK } from "./audiences.ts";
import { loadConfig } from "./config.ts";
import type { Db } from "./db.ts";
import { memoryStore } from "./files.ts";
import type { GitHub } from "./github.ts";
import { signSession } from "./session.ts";

/** For tests: the web app's own API, called as whoever's named. The demo's people are in seed.ts. */
export function workCaller(db: Db, github: GitHub | null = null, apiUrl = "") {
  const config = loadConfig({
    ENVIRONMENT: "local",
    SESSION_KEY_APP: "a".repeat(64),
    SESSION_KEY_DESK: "d".repeat(64),
    COOKIE_SECURE: "false",
    DATABASE_URL: "postgres://not-used-in-tests",
    GITHUB_API_URL: apiUrl,
  });
  const app = createApp(config, db, null, github, memoryStore());
  return async (person: string, method: string, path: string, body?: unknown) => {
    const form = body instanceof FormData;
    const response = await app.request(`/api/work${path}`, {
      method,
      headers: {
        Origin: "http://localhost:5173",
        Cookie: `${WORK.cookie}=${await signSession(person, WORK, config)}`,
        ...(form ? {} : { "Content-Type": "application/json" }),
      },
      body: form ? body : body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: response.status, body: (await response.json()) as Record<string, unknown> };
  };
}

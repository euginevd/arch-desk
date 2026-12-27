import { BUSINESS_CASE, caseWrites } from "./case-writer.ts";
import { REQUEST_ADVICE, requestAdvises } from "./request-adviser.ts";
import { REQUEST_TURN, requestTalker } from "./request-helper.ts";
import { type Answers, type Play, playing, standInTeam } from "@arch-desk/architecture/testing";
import type { Rule } from "@arch-desk/schemas";
import { createApp } from "./app.ts";
import { WORK } from "./audiences.ts";
import { loadConfig } from "./config.ts";
import type { Db } from "./db.ts";
import { DESK_QUESTION } from "./desk.ts";
import { deskAnswerer } from "./desk-runner.ts";
import { DRAFT_HELP, draftHelper } from "./draft-help.ts";
import { draftWriter } from "./draft-writer.ts";
import { DRAFT_PICTURE } from "./draft-pictures.ts";
import { DRAFT_TURN } from "./drafts.ts";
import { pictureReader } from "./picture-reader.ts";
import { designReview } from "./design-runner.ts";
import { DESIGN_REVIEW } from "./designs.ts";
import { memoryStore } from "./files.ts";
import type { GitHub } from "./github.ts";
import { createLoop, type Loop } from "./loop.ts";
import { FINDING_QUESTION, questionAnswerer } from "./questions.ts";
import { signSession } from "./session.ts";
import { RULE } from "./testing-designs.ts";
import { threatModelWriter } from "./threat-model-jobs.ts";
import { THREAT_MODEL } from "./threat-models.ts";

// For tests: the whole app as the web app uses it, and an engine whose agents are stand-ins.

const ORIGIN = "http://localhost:5173";

export interface Answered<T> {
  status: number;
  body: T;
  text: string;
  headers: Headers;
}

export function workApp(
  db: Db,
  github: GitHub | null = null,
  apiUrl = "",
  env: Record<string, string> = {},
) {
  const config = loadConfig({
    ENVIRONMENT: "local",
    SESSION_KEY_APP: "a".repeat(64),
    SESSION_KEY_DESK: "d".repeat(64),
    COOKIE_SECURE: "false",
    DATABASE_URL: "postgres://not-used-in-tests",
    LOCAL_SIGN_IN: "true",
    ...(apiUrl && { GITHUB_API_URL: apiUrl }),
    ...env,
  });
  const app = createApp(config, db, null, github, memoryStore());

  async function call<T = Record<string, unknown>>(
    person: string,
    method: string,
    path: string,
    body?: unknown,
    headers: Record<string, string> = {},
  ): Promise<Answered<T>> {
    const form = body instanceof FormData;
    const response = await app.request(`/api/work${path}`, {
      method,
      headers: {
        Origin: ORIGIN,
        Cookie: `${WORK.cookie}=${await signSession(person, WORK, config)}`,
        ...(form ? {} : { "Content-Type": "application/json" }),
        ...headers,
      },
      body: form ? body : body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text();
    const isJson = response.headers.get("Content-Type")?.startsWith("application/json");
    return {
      status: response.status,
      body: (isJson ? JSON.parse(text) : null) as T,
      text,
      headers: response.headers,
    };
  }

  /** Sends a design in as one file, or a new version of one. */
  const send = async (person: string, text: string, over: { name?: string; to?: string } = {}) => {
    const form = new FormData();
    form.set("name", over.name ?? "Case summaries");
    form.set("aiSystem", "true");
    form.append("files", new File([text], "design.md"));
    const path = over.to ? `/designs/${over.to}/versions` : "/designs";
    const sent = await call<{ id: string; version: number; review: { id: string } | null }>(
      person,
      "POST",
      path,
      form,
    );
    return sent.body;
  };
  return { call, send };
}

/**
 * An engine that runs until `close`. Anyone not in `answers` finds nothing wrong, and the assistant
 * plays `desk`.
 */
export function engine(
  db: Db,
  answers: () => Record<string, Answers>,
  rules: Rule[] = [RULE],
  desk: Play = () => [],
) {
  const modelsFor = () => standInTeam(rules, answers());
  const loop: Loop = createLoop({
    db,
    handlers: {
      [DESIGN_REVIEW]: designReview({ modelsFor }),
      [FINDING_QUESTION]: questionAnswerer({ modelsFor }),
      [THREAT_MODEL]: threatModelWriter({ modelsFor }),
      [DESK_QUESTION]: deskAnswerer({ modelFor: () => playing(desk) }),
      [DRAFT_TURN]: draftWriter({ modelFor: () => playing(desk) }),
      [DRAFT_HELP]: draftHelper({ modelFor: () => playing(desk) }),
      [DRAFT_PICTURE]: pictureReader({ modelFor: () => playing(desk) }),
      [REQUEST_TURN]: requestTalker({ modelFor: () => playing(desk) }),
      [REQUEST_ADVICE]: requestAdvises({ modelFor: () => playing(desk) }),
      [BUSINESS_CASE]: caseWrites({ modelFor: () => playing(desk) }),
    },
    hasModel: true,
    pollMs: 10,
    log: () => undefined,
  });
  loop.start();
  return loop;
}

export const past = (db: Db, days: number) =>
  db.query(
    `UPDATE design_reviews SET created_at = created_at - $1 * interval '1 day'
      WHERE status NOT IN ('signed', 'sent-back', 'rejected')`,
    [days],
  );

/** For tests that only call the API: the same app, with a GitHub of their own. */
export function workCaller(db: Db, github: GitHub | null = null, apiUrl = "") {
  return workApp(db, github, apiUrl).call;
}

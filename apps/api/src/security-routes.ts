import { theFive } from "@arch-desk/architecture";
import type { Worker } from "./roles.ts";
import { modelIdFor } from "@arch-desk/engine";
import { agentScore, allScores } from "./accuracy.ts";
import { WORK } from "./audiences.ts";
import { budgetOf } from "./budget.ts";
import type { Config } from "./config.ts";
import type { Db } from "./db.ts";
import { deskAssistant } from "./desk-agent.ts";
import { LIMITS } from "./limits.ts";
import { modelChoice } from "./model-choice.ts";
import type { Provider } from "./oidc.ts";
import type { ProviderTerms } from "./provider-terms.ts";
import { retention } from "./retention.ts";
import { countFailedSignIns } from "./sign-in-failures.ts";
import { type On, SIGN_FRESH_SECONDS } from "./work.ts";

// The Security page. What's the same on every install is in the page's own words, and the code
// holds it. This says what differs: how this server is set up, and what has happened on it.

const DAY_MS = 86_400_000;

export interface SecurityView {
  /** Anyone can sign in as anyone. It's only for a demo, with made-up designs. */
  demo: boolean;
  /** How people here sign in. */
  signIn: "demo" | "passkey" | "work-login";
  failed: { day: number; week: number };
  /** How long a session lasts, and how recent a sign-in has to be to sign a decision. */
  sessionHours: number;
  signMinutes: number;
  /** Designs and records are encrypted before they're stored. */
  sealed: boolean;
  /** The web address is https, and so is its cookie. */
  https: boolean;
  /** Days designs are kept, or null for good. */
  keepDays: number | null;
  budget: { monthlyUsd: number | null; spentUsd: number };
  /** Whether someone has to confirm what the AI model's provider keeps before anything is sent. */
  provider: { waiting: boolean; confirmed: boolean; writingHelp: string | null };
  /** What each kind of agent can call. */
  tools: { architects: number; assistant: number };
  /** Times the five met a planted instruction in their accuracy tests. Null: not tested yet. */
  planted: { met: number; followed: number } | null;
  /** In an hour, for one person and for everyone. */
  reviewsAnHour: { each: number; all: number };
}

interface SecurityDeps {
  db: Db;
  provider: Provider | null;
  terms: ProviderTerms;
  /** The model that writes in a draft while the reviews run on rules in code. */
  answersFor: (worker: Worker) => { writing: string | null };
}

export function securityRoutes(
  on: On,
  config: Config,
  { db, provider, terms, answersFor }: SecurityDeps,
) {
  const kept = retention(db);
  on("GET", "/security", "guardrails.manage", async (c) => {
    const { orgId } = c.get("worker");
    const failedIn = (days: number) =>
      countFailedSignIns(db, orgId, new Date(Date.now() - days * DAY_MS));
    const [day, week, keep, budget, providers, choice, scores] = await Promise.all([
      failedIn(1),
      failedIn(7),
      kept.get(orgId),
      budgetOf(db, orgId),
      terms.list(orgId),
      modelChoice(db, orgId),
      allScores(db, orgId),
    ]);
    const agents = theFive();
    const tested = agents.flatMap(
      (agent) => agentScore(agent, modelIdFor(agent, choice), scores)?.followed ?? [],
    );
    const sum = (key: "got" | "of") => tested.reduce((total, each) => total + each[key], 0);
    const view: SecurityView = {
      demo: config.LOCAL_SIGN_IN,
      signIn: config.LOCAL_SIGN_IN ? "demo" : provider ? "work-login" : "passkey",
      failed: { day, week },
      sessionHours: WORK.ttl / 3600,
      signMinutes: SIGN_FRESH_SECONDS / 60,
      sealed: Boolean(config.DATA_KEY),
      https:
        config.COOKIE_SECURE && config.WEB_ORIGINS.every((origin) => origin.startsWith("https://")),
      keepDays: keep.days,
      budget: { monthlyUsd: budget.monthlyUsd, spentUsd: budget.spentUsd },
      provider: {
        waiting: providers.some((each) => each.needed),
        confirmed: providers.length > 0 && providers.every((each) => each.confirmed),
        writingHelp: answersFor(c.get("worker")).writing,
      },
      tools: {
        architects: agents.reduce((total, agent) => total + agent.tools.length, 0),
        assistant: deskAssistant().tools.length,
      },
      planted: tested.length < agents.length ? null : { met: sum("of"), followed: sum("got") },
      reviewsAnHour: { each: LIMITS.reviews.each, all: LIMITS.reviews.all },
    };
    return c.json(view);
  });
}

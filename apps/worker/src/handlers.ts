import { join } from "node:path";
import { sealerFrom } from "@arch-desk/api/crypto";
import type { Db } from "@arch-desk/api/db";
import { DESK_QUESTION } from "@arch-desk/api/desk";
import { deskAnswerer } from "@arch-desk/api/desk-runner";
import { designReview } from "@arch-desk/api/design-runner";
import { DRAFT_TURN } from "@arch-desk/api/drafts";
import { DRAFT_HELP, draftHelper } from "@arch-desk/api/draft-help";
import { DESIGN_WRITER, draftWriter } from "@arch-desk/api/draft-writer";
import { DRAFT_PICTURE } from "@arch-desk/api/draft-pictures";
import { BUSINESS_CASE, CASE_WRITER, caseWrites } from "@arch-desk/api/case-writer";
import { REQUEST_ADVICE, REQUEST_ADVISER, requestAdvises } from "@arch-desk/api/request-adviser";
import { REQUEST_HELPER, REQUEST_TURN, requestTalker } from "@arch-desk/api/request-helper";
import { pictureReader } from "@arch-desk/api/picture-reader";
import { DESIGN_REVIEW } from "@arch-desk/api/designs";
import { folderStore } from "@arch-desk/api/files";
import { githubApps } from "@arch-desk/api/github-app";
import type { JobHandlers } from "@arch-desk/api/loop";
import { PORTFOLIO_PLAN } from "@arch-desk/api/portfolio";
import { portfolioPlan } from "@arch-desk/api/portfolio-runner";
import { FINDING_QUESTION, questionAnswerer } from "@arch-desk/api/questions";
import { MODEL_TEST } from "@arch-desk/api/model-tests";
import { preparer } from "@arch-desk/api/prepare";
import { subscriptionOn } from "@arch-desk/api/features";
import { reachFrom } from "@arch-desk/api/reach";
import { GO_LIVE_REVIEW } from "@arch-desk/api/reviews";
import { goLiveReview } from "@arch-desk/api/runner";
import { systems } from "@arch-desk/api/systems";
import { threatModelWriter } from "@arch-desk/api/threat-model-jobs";
import { THREAT_MODEL } from "@arch-desk/api/threat-models";
import { FACTORY_STEP } from "@arch-desk/api/factory";
import { factoryStep } from "@arch-desk/api/factory-job";
import { hasScore, type Score } from "@arch-desk/architecture";
import {
  type Agent,
  anthropicModel,
  type LanguageModel,
  type ModelChoice,
  ModelRefused,
  MODELS,
  modelsFrom,
} from "@arch-desk/engine";
import { planModel, type PlanStopped } from "@arch-desk/evals";
import { vaultFrom } from "@arch-desk/api/vault";
import type { WorkerConfig } from "./config.ts";
import { modelTest } from "./model-test.ts";
import { practiceModel, practicePlanners } from "./practice.ts";

const claude = (config: WorkerConfig, apiKey: string) => (id: string) =>
  anthropicModel({ apiKey, workspaceId: config.ANTHROPIC_WORKSPACE_ID, model: id });

/** Whether this engine has a model, or rules in code, with the subscription switched off. */
const hasOwn = (config: WorkerConfig) =>
  config.PRACTICE_ANSWERS || config.ANTHROPIC_API_KEY !== undefined;

/**
 * What this engine can run now, and whether it has a model for it. A demo's switch moves all of it
 * to the owner's own Claude plan, and none of that ever goes to the API key: with the plan at its
 * limit, or no token, the work stops and says so.
 */
export function engineFor(config: WorkerConfig, db: Db) {
  const own = handlersFor(config, db);
  if (!config.DEMO) {
    return {
      handlers: () => Promise.resolve(own),
      hasModel: () => Promise.resolve(hasOwn(config)),
    };
  }
  const token = config.CLAUDE_CODE_OAUTH_TOKEN ?? "";
  const onPlan = modelHandlers(config, db, (model) => planModel({ token, model }));
  return {
    handlers: async () => ((await subscriptionOn(db)) ? onPlan : own),
    hasModel: async () => ((await subscriptionOn(db)) ? token !== "" : hasOwn(config)),
  };
}

/** What it can run with the subscription off. With no model, every job waits in the queue. */
export function handlersFor(config: WorkerConfig, db: Db): JobHandlers {
  if (config.PRACTICE_ANSWERS) return practiceHandlers(config);
  if (!config.ANTHROPIC_API_KEY) return {};
  return modelHandlers(config, db, claude(config, config.ANTHROPIC_API_KEY));
}

/** Every kind of job, on a real model. A new kind of review is one more line here. */
function modelHandlers(
  config: WorkerConfig,
  db: Db,
  anthropic: (model: string) => LanguageModel,
): JobHandlers {
  const sealer = sealerFrom(config);
  const modelsFor = (choice: ModelChoice, scores: readonly Score[]) =>
    modelsFrom({
      connect: { anthropic },
      choice,
      scored: (agent, model) => hasScore(agent, model, scores),
    });
  return {
    [DESIGN_REVIEW]: designReview({
      modelsFor,
      files: folderStore(config.FILES_DIR, vaultFrom(config)),
      limits: {
        tokens: config.DESIGN_REVIEW_MAX_TOKENS,
        minutes: config.DESIGN_REVIEW_MAX_MINUTES,
      },
    }),
    [FINDING_QUESTION]: questionAnswerer({ modelsFor }),
    [THREAT_MODEL]: threatModelWriter({ modelsFor }),
    // The assistant stays on the model in its own file. A switch needs a score for each agent, and
    // the scores are the five AI reviewers'.
    [DESK_QUESTION]: deskAnswerer({ modelFor: modelsFor({}, []) }),
    [DRAFT_TURN]: draftWriter({ modelFor: modelsFor({}, []) }),
    [DRAFT_HELP]: draftHelper({ modelFor: modelsFor({}, []) }),
    [DRAFT_PICTURE]: pictureReader({ modelFor: modelsFor({}, []) }),
    [REQUEST_TURN]: requestTalker({ modelFor: modelsFor({}, []) }),
    [REQUEST_ADVICE]: requestAdvises({ modelFor: modelsFor({}, []) }),
    [BUSINESS_CASE]: caseWrites({ modelFor: modelsFor({}, []) }),
    // Left out of practice answers: rules in code can't write an app.
    [FACTORY_STEP]: factoryStep({
      modelFor: modelsFor({}, []),
      folder: config.FACTORY_DIR ?? join(config.FILES_DIR, "factory"),
    }),
    // The planners stay on the model in their own files too, until there are scores for them.
    [PORTFOLIO_PLAN]: portfolioPlan({
      modelFor: modelsFor({}, []),
      limits: {
        tokens: config.DESIGN_REVIEW_MAX_TOKENS,
        minutes: config.DESIGN_REVIEW_MAX_MINUTES,
      },
    }),
    [MODEL_TEST]: modelTest({
      reach(model) {
        const option = MODELS.find((each) => each.id === model);
        if (option?.provider !== "anthropic")
          throw new ModelRefused(`Nothing connects to ${model}.`);
        return anthropic(model);
      },
      ...planOf(config),
    }),
    [GO_LIVE_REVIEW]: goLiveReview({
      model: anthropic(config.REVIEW_MODEL),
      modelId: config.REVIEW_MODEL,
      prepare: preparer({
        systems: systems(db),
        sealer,
        github: githubApps(db, { sealer, apiUrl: config.GITHUB_API_URL }).app,
        reach: reachFrom(config),
      }),
      budgets: { maxTokens: config.REVIEW_MAX_TOKENS },
    }),
  };
}

/** The owner's own Claude plan, for a demo's test runs. A real install never reaches one. */
function planOf({ DEMO, CLAUDE_CODE_OAUTH_TOKEN: token }: WorkerConfig) {
  if (!DEMO || !token) return {};
  return {
    plan: (model: string, onStopped: (why: PlanStopped) => void) =>
      planModel({ token, model, onStopped }),
  };
}

/**
 * With WRITING_HELP, four agents get the real model: the design writer, only to write sections, and the
 * three that work on requests. Everyone else stays on rules in code.
 * In a demo with the owner's plan connected it's on that, and never falls back to the API key.
 */
export function writerFor(config: WorkerConfig): (agent: Agent) => LanguageModel {
  const { WRITING_HELP: helps, ANTHROPIC_API_KEY: apiKey, CLAUDE_CODE_OAUTH_TOKEN: token } = config;
  if (!helps) return practiceModel;
  const writes = ({ name }: Agent) =>
    [REQUEST_HELPER, REQUEST_ADVISER, CASE_WRITER, DESIGN_WRITER].includes(name);
  if (config.DEMO && token) {
    return (agent) =>
      writes(agent) ? planModel({ token, model: agent.model }) : practiceModel(agent);
  }
  if (!apiKey) return practiceModel;
  const real = modelsFrom({ connect: { anthropic: claude(config, apiKey) } });
  return (agent) => (writes(agent) ? real(agent) : practiceModel(agent));
}

/**
 * The demo with no model for its reviews. Everything on a design's way to a signature is here. A go-live
 * review needs the real thing, so it waits. A model's test runs only on the owner's own Claude plan.
 */
function practiceHandlers(config: WorkerConfig): JobHandlers {
  const modelsFor = () => practiceModel;
  const writer = writerFor(config);
  return {
    [DESIGN_REVIEW]: designReview({
      modelsFor,
      files: folderStore(config.FILES_DIR, vaultFrom(config)),
    }),
    [FINDING_QUESTION]: questionAnswerer({ modelsFor }),
    [THREAT_MODEL]: threatModelWriter({ modelsFor }),
    [DESK_QUESTION]: deskAnswerer({ modelFor: practiceModel }),
    [DRAFT_TURN]: draftWriter({ modelFor: writer }),
    [DRAFT_HELP]: draftHelper({ modelFor: writer }),
    [DRAFT_PICTURE]: pictureReader({ modelFor: practiceModel }),
    [REQUEST_TURN]: requestTalker({ modelFor: writer }),
    [REQUEST_ADVICE]: requestAdvises({ modelFor: writer }),
    [BUSINESS_CASE]: caseWrites({ modelFor: writer }),
    [PORTFOLIO_PLAN]: portfolioPlan({ modelFor: practicePlanners() }),
    [MODEL_TEST]: modelTest({
      reach: () => {
        throw new ModelRefused("This demo doesn't use an AI model for reviews.");
      },
      ...planOf(config),
    }),
  };
}

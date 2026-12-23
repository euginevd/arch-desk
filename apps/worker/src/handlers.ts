import { sealerFrom } from "@arch-desk/api/crypto";
import type { Db } from "@arch-desk/api/db";
import { DESK_QUESTION } from "@arch-desk/api/desk";
import { deskAnswerer } from "@arch-desk/api/desk-runner";
import { designReview } from "@arch-desk/api/design-runner";
import { DRAFT_TURN } from "@arch-desk/api/drafts";
import { draftWriter } from "@arch-desk/api/draft-writer";
import { DRAFT_PICTURE } from "@arch-desk/api/draft-pictures";
import { pictureReader } from "@arch-desk/api/picture-reader";
import { DESIGN_REVIEW } from "@arch-desk/api/designs";
import { folderStore } from "@arch-desk/api/files";
import { githubFrom } from "@arch-desk/api/github";
import type { JobHandlers } from "@arch-desk/api/loop";
import { PORTFOLIO_PLAN } from "@arch-desk/api/portfolio";
import { portfolioPlan } from "@arch-desk/api/portfolio-runner";
import { FINDING_QUESTION, questionAnswerer } from "@arch-desk/api/questions";
import { MODEL_TEST } from "@arch-desk/api/model-tests";
import { preparer } from "@arch-desk/api/prepare";
import { reachFrom } from "@arch-desk/api/reach";
import { GO_LIVE_REVIEW } from "@arch-desk/api/reviews";
import { goLiveReview } from "@arch-desk/api/runner";
import { systems } from "@arch-desk/api/systems";
import { threatModelWriter } from "@arch-desk/api/threat-model-jobs";
import { THREAT_MODEL } from "@arch-desk/api/threat-models";
import { hasScore, type Score } from "@arch-desk/architecture";
import {
  anthropicModel,
  type ModelChoice,
  ModelRefused,
  MODELS,
  modelsFrom,
} from "@arch-desk/engine";
import { vaultFrom } from "@arch-desk/api/vault";
import type { WorkerConfig } from "./config.ts";
import { modelTest } from "./model-test.ts";
import { practiceModel, practicePlanners } from "./practice.ts";

/**
 * What this engine can run, by the kind of job. A new kind of review is one more line here. With
 * no model there's nothing it can run, so every job waits in the queue.
 */
export function handlersFor(config: WorkerConfig, db: Db): JobHandlers {
  if (config.PRACTICE_ANSWERS) return practiceHandlers(config);
  if (!config.ANTHROPIC_API_KEY) return {};
  const apiKey = config.ANTHROPIC_API_KEY;
  const anthropic = (id: string) =>
    anthropicModel({ apiKey, workspaceId: config.ANTHROPIC_WORKSPACE_ID, model: id });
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
    [DRAFT_PICTURE]: pictureReader({ modelFor: modelsFor({}, []) }),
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
    }),
    [GO_LIVE_REVIEW]: goLiveReview({
      model: anthropic(config.REVIEW_MODEL),
      modelId: config.REVIEW_MODEL,
      prepare: preparer({
        systems: systems(db),
        sealer: sealerFrom(config),
        github: githubFrom(config),
        reach: reachFrom(config),
      }),
      budgets: { maxTokens: config.REVIEW_MAX_TOKENS },
    }),
  };
}

/**
 * The demo with no model. Everything on a design's way to a signature is here. A go-live review and
 * a model's test need the real thing, so those wait.
 */
function practiceHandlers(config: WorkerConfig): JobHandlers {
  const modelsFor = () => practiceModel;
  return {
    [DESIGN_REVIEW]: designReview({
      modelsFor,
      files: folderStore(config.FILES_DIR, vaultFrom(config)),
    }),
    [FINDING_QUESTION]: questionAnswerer({ modelsFor }),
    [THREAT_MODEL]: threatModelWriter({ modelsFor }),
    [DESK_QUESTION]: deskAnswerer({ modelFor: practiceModel }),
    [DRAFT_TURN]: draftWriter({ modelFor: practiceModel }),
    [DRAFT_PICTURE]: pictureReader({ modelFor: practiceModel }),
    [PORTFOLIO_PLAN]: portfolioPlan({ modelFor: practicePlanners() }),
  };
}

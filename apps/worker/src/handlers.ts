import { sealerFrom } from "@arch-desk/api/crypto";
import type { Db } from "@arch-desk/api/db";
import { designReview } from "@arch-desk/api/design-runner";
import { DESIGN_REVIEW } from "@arch-desk/api/designs";
import { githubFrom } from "@arch-desk/api/github";
import type { JobHandlers } from "@arch-desk/api/loop";
import { FINDING_QUESTION, questionAnswerer } from "@arch-desk/api/questions";
import { preparer } from "@arch-desk/api/prepare";
import { GO_LIVE_REVIEW } from "@arch-desk/api/reviews";
import { goLiveReview } from "@arch-desk/api/runner";
import { systems } from "@arch-desk/api/systems";
import { hasScore } from "@arch-desk/architecture";
import { anthropicModel, type ModelChoice, modelsFrom } from "@arch-desk/engine";
import type { WorkerConfig } from "./config.ts";

/**
 * What this engine can run, by the kind of job. A new kind of review is one more line here. With
 * no model there's nothing it can run, so every job waits in the queue.
 */
export function handlersFor(config: WorkerConfig, db: Db): JobHandlers {
  if (!config.ANTHROPIC_API_KEY) return {};
  const apiKey = config.ANTHROPIC_API_KEY;
  const anthropic = (id: string) =>
    anthropicModel({ apiKey, workspaceId: config.ANTHROPIC_WORKSPACE_ID, model: id });
  const modelsFor = (choice: ModelChoice) =>
    modelsFrom({ connect: { anthropic }, choice, scored: hasScore });
  return {
    [DESIGN_REVIEW]: designReview({ modelsFor }),
    [FINDING_QUESTION]: questionAnswerer({ modelsFor }),
    [GO_LIVE_REVIEW]: goLiveReview({
      model: anthropic(config.REVIEW_MODEL),
      modelId: config.REVIEW_MODEL,
      prepare: preparer({
        systems: systems(db),
        sealer: sealerFrom(config),
        github: githubFrom(config),
      }),
      budgets: { maxTokens: config.REVIEW_MAX_TOKENS },
    }),
  };
}

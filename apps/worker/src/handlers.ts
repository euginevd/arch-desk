import { sealerFrom } from "@arch-desk/api/crypto";
import type { Db } from "@arch-desk/api/db";
import { githubFrom } from "@arch-desk/api/github";
import type { JobHandlers } from "@arch-desk/api/loop";
import { preparer } from "@arch-desk/api/prepare";
import { GO_LIVE_REVIEW } from "@arch-desk/api/reviews";
import { goLiveReview } from "@arch-desk/api/runner";
import { systems } from "@arch-desk/api/systems";
import { anthropicModel } from "@arch-desk/engine";
import type { WorkerConfig } from "./config.ts";

/**
 * What this engine can run, by the kind of job. A new kind of review is one more line here. With
 * no model there's nothing it can run, so every job waits in the queue.
 */
export function handlersFor(config: WorkerConfig, db: Db): JobHandlers {
  if (!config.ANTHROPIC_API_KEY) return {};
  const model = anthropicModel({
    apiKey: config.ANTHROPIC_API_KEY,
    workspaceId: config.ANTHROPIC_WORKSPACE_ID,
    model: config.REVIEW_MODEL,
  });
  return {
    [GO_LIVE_REVIEW]: goLiveReview({
      model,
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

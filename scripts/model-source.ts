import { PLAN_TOKEN, planModel, type PlanStopped } from "../evals/src/index.ts";
import { anthropicModel, type LanguageModel } from "../packages/engine/src/index.ts";

const stop = (why: string): never => {
  console.error(why);
  process.exit(1);
};

/**
 * What a script's calls to a model run on: the owner's Claude plan, or the API key. `--on` wins, then
 * EVALS_ON. With neither, it's the plan when .env has a token for one, so nothing is spent by
 * accident. It never moves from one to the other part way.
 */
export function modelSource(asked: string | undefined) {
  const on = asked || process.env.EVALS_ON || (process.env[PLAN_TOKEN] ? "plan" : "api-key");
  if (on !== "api-key" && on !== "plan") return stop("--on and EVALS_ON take api-key or plan.");
  const onPlan = on === "plan";
  const name = onPlan ? PLAN_TOKEN : "ANTHROPIC_API_KEY";
  const key = process.env[name] ?? "";
  if (!key) {
    stop(`Set ${name} in .env first.${onPlan ? " Run claude setup-token to make one." : ""}`);
  }
  console.log(onPlan ? "On your Claude plan. No API credit is used.\n" : "On the API key.\n");
  return {
    onPlan,
    reach: (
      model: string,
      onStopped: (why: PlanStopped) => void = (why) => {
        stop(why.message);
      },
    ): LanguageModel =>
      onPlan
        ? planModel({ token: key, model, onStopped })
        : anthropicModel({
            apiKey: key,
            workspaceId: process.env.ANTHROPIC_WORKSPACE_ID || undefined,
            model,
          }),
    /** What a run came to, in words. */
    cost: (dollars: number | null) =>
      dollars === null
        ? "There's no price for one of the models."
        : onPlan
          ? `On your Claude plan. On an API key it would be about US$${dollars.toFixed(2)}.`
          : `About US$${dollars.toFixed(2)}.`,
  };
}

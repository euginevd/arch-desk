import { inTodaysWords } from "./old-words.ts";

/** What a record has where a model's name goes, when rules in code answered and no AI model did. */
export const BUILT_IN = "Built-in checks (no AI model)";

/** Whether only the built-in checks answered. They look for a few known problems, not every standard. */
export const onlyBuiltIn = (models: readonly string[]) =>
  models.length > 0 && models.every((model) => inTodaysWords(model) === BUILT_IN);

/* The whole API, one name for each area. A new area is a file beside this one and a line below. */
import { createAgents } from "./agents";
import { createCall, type Hooks } from "./client";
import { createModels } from "./models";
import { createRules } from "./rules";
import { createSession } from "./session";
import { createSettings } from "./settings";
import { createTesting } from "./testing";

export type * from "./agents";
export { ApiError, problem } from "./client";
export type * from "./models";
export type * from "./rules";
export type * from "./session";
export type * from "./settings";
export * from "./testing";

export function createApi(hooks?: Hooks) {
  const call = createCall(hooks);
  return {
    agents: createAgents(call),
    models: createModels(call),
    rules: createRules(call),
    session: createSession(call),
    settings: createSettings(call),
    testing: createTesting(call),
  };
}
export type Api = ReturnType<typeof createApi>;

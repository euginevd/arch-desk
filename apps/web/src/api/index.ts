/* The whole API, one name for each area. A new area is a file beside this one and a line below. */
import { createCall, type Hooks } from "./client";
import { createDecisions } from "./decisions";
import { createSession } from "./session";
import { createSettings } from "./settings";
import { createTesting } from "./testing";

export { ApiError, problem } from "./client";
export * from "./decisions";
export type * from "./session";
export type * from "./settings";
export * from "./testing";

export function createApi(hooks?: Hooks) {
  const call = createCall(hooks);
  return {
    decisions: createDecisions(call),
    session: createSession(call),
    settings: createSettings(call),
    testing: createTesting(call),
  };
}
export type Api = ReturnType<typeof createApi>;

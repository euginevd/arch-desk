/* The whole API, one name for each area. A new area is a file beside this one and a line below. */
import { createCall, type Hooks } from "./client";
import { createDesigns } from "./designs";
import { createHome } from "./home";
import { createReview } from "./review";
import { createSession } from "./session";
import { createSettings } from "./settings";
import { createTesting } from "./testing";

export { ApiError, problem } from "./client";
export type * from "./designs";
export type * from "./home";
export type * from "./review";
export type * from "./session";
export type * from "./settings";
export * from "./testing";

export function createApi(hooks?: Hooks) {
  const call = createCall(hooks);
  return {
    designs: createDesigns(call),
    home: createHome(call),
    review: createReview(call),
    session: createSession(call),
    settings: createSettings(call),
    testing: createTesting(call),
  };
}
export type Api = ReturnType<typeof createApi>;

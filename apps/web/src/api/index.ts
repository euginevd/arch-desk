/* The whole API, one name for each area. A new area is a file beside this one and a line below. */
import { createAgents } from "./agents";
import { createCall, type Hooks } from "./client";
import { createDrafts } from "./drafts";
import { createDesigns } from "./designs";
import { createFactory } from "./factory";
import { createGate } from "./gate";
import { createHome } from "./home";
import { createRequests } from "./requests";
import { createMessages } from "./messages";
import { createPortfolio } from "./portfolio";
import { createPictures } from "./pictures";
import { createRedTeam } from "./red-team";
import { createReview } from "./review";
import { createModels } from "./models";
import { createRules } from "./rules";
import { createDecisions } from "./decisions";
import { createDesk } from "./desk";
import { createSession } from "./session";
import { createSettings } from "./settings";
import { createSystems } from "./systems";
import { createTemplates } from "./templates";
import { createTesting } from "./testing";

export type * from "./agents";
export { ApiError, problem } from "./client";
export type * from "./designs";
export * from "./drafts";
export type * from "./factory";
export { evidenceUrl } from "./factory";
export * from "./gate";
export type * from "./home";
export * from "./requests";
export type * from "./messages";
export type * from "./portfolio";
export type * from "./pictures";
export type * from "./red-team";
export type * from "./review";
export { copyUrl, originalUrl } from "./review";
export type * from "./models";
export type * from "./rules";
export * from "./decisions";
export type * from "./desk";
export type * from "./session";
export type * from "./settings";
export { auditExport } from "./settings";
export type * from "./systems";
export { AI_SYSTEMS_URL } from "./systems";
export * from "./templates";
export * from "./testing";

export function createApi(hooks?: Hooks) {
  const call = createCall(hooks);
  return {
    designs: createDesigns(call),
    drafts: createDrafts(call),
    factory: createFactory(call),
    gate: createGate(call),
    home: createHome(call),
    requests: createRequests(call),
    messages: createMessages(call),
    portfolio: createPortfolio(call),
    pictures: createPictures(call),
    redTeam: createRedTeam(call),
    review: createReview(call),
    agents: createAgents(call),
    models: createModels(call),
    rules: createRules(call),
    decisions: createDecisions(call),
    desk: createDesk(call),
    session: createSession(call),
    settings: createSettings(call),
    systems: createSystems(call),
    templates: createTemplates(call),
    testing: createTesting(call),
  };
}
export type Api = ReturnType<typeof createApi>;

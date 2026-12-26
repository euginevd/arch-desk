import { type Agent, agentCalled } from "@arch-desk/engine";

// The assistant's own agent. It takes no part in a review: it only answers the people who use it.

export const DESK_ASSISTANT = "desk-assistant";
export const deskAssistant = (): Agent => agentCalled(DESK_ASSISTANT);

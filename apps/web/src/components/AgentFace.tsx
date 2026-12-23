import { AssistantMark } from "@arch-desk/ui";
import { AgentIcon } from "./AgentIcon";

/** An agent's icon. The assistant keeps its own mark, the one on Ask the desk. */
export function AgentFace({ agent, working }: { agent: string; working?: boolean }) {
  return agent === "desk-assistant" ? (
    <AssistantMark size={34} working={working ?? false} />
  ) : (
    <AgentIcon agent={agent} />
  );
}

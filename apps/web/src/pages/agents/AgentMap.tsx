import { Panel } from "@arch-desk/ui";
import type { AgentDetails, AgentGroup } from "../../api";
import { AgentFace } from "../../components/AgentFace";
import { href } from "../../route";
import { AgentAside } from "./AgentAside";

interface AgentMapProps {
  groups: readonly AgentGroup[];
  open: AgentDetails | undefined;
  /** Someone picked it, so its details take the focus. */
  picked: boolean;
}

/** Every agent by the phase its job comes up in, with the one that's open beside them. */
export function AgentMap({ groups, open, picked }: AgentMapProps) {
  // What helps everywhere comes first, so the phases stay in order beneath it.
  const everywhere = groups.filter(({ id }) => id === "every-phase");
  const inOrder = [...everywhere, ...groups.filter(({ id }) => id !== "every-phase")];
  return (
    <div className="ag-team">
      <div className="ag-phases">
        {inOrder.map(({ id, name, agents }) => (
          <Panel key={id} title={name}>
            <ul className="ag-jobs">
              {agents.map((agent) => (
                <li key={agent.name}>
                  <a
                    className="ag-node"
                    href={href("agents", agent.name)}
                    aria-current={agent === open ? "true" : undefined}
                  >
                    <AgentFace agent={agent.name} />
                    <span>
                      <b>{agent.title}</b>
                      <small>{agent.does}</small>
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </Panel>
        ))}
      </div>
      {open && <AgentAside key={open.name} agent={open} picked={picked} />}
    </div>
  );
}

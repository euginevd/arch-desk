import { Panel } from "@arch-desk/ui";
import type { AgentDetails } from "../../api";
import { AgentFace } from "../../components/AgentFace";
import { PersonIcon } from "../../components/PersonIcon";
import { href } from "../../route";
import { AgentAside } from "./AgentAside";
import { scoreWords } from "./words";

const CHIEF = "chief-architect";
const DESK = "desk-assistant";

function Node({ agent, open }: { agent: AgentDetails; open: boolean }) {
  return (
    <a
      className="ag-node"
      href={href("agents", agent.name)}
      aria-current={open ? "true" : undefined}
    >
      <AgentFace agent={agent.name} />
      <span>
        <b>{agent.title}</b>
        <small>{agent.does}</small>
        <small className="ag-node-score">{scoreWords(agent)}</small>
      </span>
    </a>
  );
}

const Person = ({ name, does, signs }: { name: string; does: string; signs?: boolean }) => (
  <div className="ag-person">
    <PersonIcon signs={signs ?? false} />
    <b>{name}</b>
    <small>{does}</small>
  </div>
);

/** From the chief to each of the others, whatever width the row has. */
function Fan({ to }: { to: number }) {
  return (
    <svg className="ag-fan" viewBox="0 0 800 60" preserveAspectRatio="none" aria-hidden="true">
      {Array.from({ length: to }, (_, at) => {
        const x = ((at + 0.5) / to) * 800;
        return <path key={at} d={`M400 0 V26 H${String(x)} V60`} />;
      })}
    </svg>
  );
}

interface TeamMapProps {
  agents: AgentDetails[];
  open: AgentDetails | undefined;
  /** Someone picked it, so its details take the focus. */
  picked: boolean;
}

/** Who hands what to whom, with the one that's open beside it. */
export function TeamMap({ agents, open, picked }: TeamMapProps) {
  const find = (name: string) => agents.find((agent) => agent.name === name);
  const [chief, desk] = [find(CHIEF), find(DESK)];
  const rest = agents.filter((agent) => agent !== chief && agent !== desk);
  // Only the architects answer to the chief. The other teams' agents do their own work, later on.
  const four = rest.filter((agent) => agent.name.endsWith("-architect"));
  const analysts = rest.filter((agent) => agent.name.endsWith("-analyst"));
  const node = (agent: AgentDetails) => (
    <Node key={agent.name} agent={agent} open={agent === open} />
  );
  return (
    <div className="ag-team">
      <Panel title="How a design is reviewed">
        <div className="ag-flow">
          <div className="ag-top">
            <Person name="Project team" does="Sends a design" />
            <span className="ag-line" aria-hidden="true" />
            {chief && node(chief)}
            <span className="ag-line" aria-hidden="true" />
            <Person name="Named architect" does="Reads the draft and signs" signs />
          </div>
          <Fan to={four.length} />
          <p className="ag-between">
            <span>Each gets its own part, and hands back what it found</span>
          </p>
          <div className="ag-four">{four.map(node)}</div>
        </div>
        {analysts.length > 0 && (
          <div className="ag-later">
            <p>Assurance Team, before what was built goes live</p>
            <div className="ag-four">{analysts.map(node)}</div>
          </div>
        )}
        {desk && (
          <div className="ag-desk">
            <p>Beside the team</p>
            {node(desk)}
          </div>
        )}
      </Panel>
      {open && <AgentAside key={open.name} agent={open} picked={picked} />}
    </div>
  );
}

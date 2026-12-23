import type { ReactNode } from "react";
import { Panel } from "@arch-desk/ui";
import type { AgentDetails } from "../../api";
import { AgentFace } from "../../components/AgentFace";
import { PersonIcon } from "../../components/PersonIcon";
import { href } from "../../route";
import { TEAMS } from "../../teams";
import { AgentAside } from "./AgentAside";
import { scoreWords } from "./words";

/** Each team's own picture: who asks, who leads and who signs. Any other team gets its name. */
type From = readonly [who: string, does: string];
const CREWS: Partial<Record<keyof typeof TEAMS, { title: string; from: From }>> = {
  architecture: { title: "How a design is reviewed", from: ["Project team", "Sends a design"] },
  assurance: { title: "How a built system is tested", from: ["Project team", "Connects it"] },
  portfolio: { title: "How every system is planned", from: ["Named architect", "Asks for a plan"] },
};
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

/** One team at work: its lead between who asks and who signs, and the others under it. */
function Crew({ from, lead, others }: { from: From; lead: ReactNode; others: ReactNode[] }) {
  return (
    <div className="ag-flow">
      <div className="ag-top">
        <Person name={from[0]} does={from[1]} />
        <span className="ag-line" aria-hidden="true" />
        {lead}
        <span className="ag-line" aria-hidden="true" />
        <Person name="Named architect" does="Reads the draft and signs" signs />
      </div>
      <Fan to={others.length} />
      <p className="ag-between">
        <span>Each gets its own part, and hands back what it found</span>
      </p>
      <div className="ag-four">{others}</div>
    </div>
  );
}

/** Who hands what to whom in each team, with the one that's open beside it. */
export function TeamMap({ agents, open, picked }: TeamMapProps) {
  const desk = agents.find((agent) => agent.name === DESK);
  const node = (agent: AgentDetails) => (
    <Node key={agent.name} agent={agent} open={agent === open} />
  );
  const crews = (Object.keys(TEAMS) as (keyof typeof TEAMS)[]).flatMap((id) => {
    const names: readonly string[] = TEAMS[id].agents.map(([name]) => name);
    const own = agents.filter((agent) => names.includes(agent.name));
    const lead = own.find((agent) => agent.name === TEAMS[id].lead);
    const from: From = ["Project team", "Asks for it"];
    const picture = CREWS[id] ?? { title: TEAMS[id].name, from };
    return lead ? [{ id, ...picture, lead, others: own.filter((each) => each !== lead) }] : [];
  });
  return (
    <div className="ag-team">
      <div className="ag-crews">
        {crews.map(({ id, title, from, lead, others }, at) => (
          <Panel key={id} title={title}>
            <Crew from={from} lead={node(lead)} others={others.map(node)} />
            {desk && at === 0 && (
              <div className="ag-desk">
                <p>Beside the team</p>
                {node(desk)}
              </div>
            )}
          </Panel>
        ))}
      </div>
      {open && <AgentAside key={open.name} agent={open} picked={picked} />}
    </div>
  );
}

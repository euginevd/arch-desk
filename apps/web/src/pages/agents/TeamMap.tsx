import type { ReactNode } from "react";
import { Panel } from "@arch-desk/ui";
import type { AgentDetails } from "../../api";
import { AgentIcon } from "../../components/AgentIcon";
import { AgentFace } from "../../components/AgentFace";
import { PersonIcon } from "../../components/PersonIcon";
import { href } from "../../route";
import { TEAMS } from "../../teams";
import { AgentAside } from "./AgentAside";
import { scoreWords } from "./words";

/** Each team's own picture: who asks, who leads and who signs. Any other team gets its name. */
type From = readonly [who: string, does: string, passes: string];
const CREWS: Partial<Record<keyof typeof TEAMS, { title: string; from: From }>> = {
  architecture: {
    title: "How a design is reviewed",
    from: ["Project team", "Sends a design", "Submits"],
  },
  assurance: {
    title: "How a built system is tested",
    from: ["Project team", "Connects it", "Connects"],
  },
  portfolio: {
    title: "How every system is planned",
    from: ["Named architect", "Asks for a plan", "Asks"],
  },
};
/** Agents a team is meant to have, with nothing built yet. */
type Missing = readonly (readonly [name: string, title: string, does: string])[];
const missingFrom = (id: keyof typeof TEAMS): Missing => {
  const team = TEAMS[id];
  return "planned" in team ? team.planned : [];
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

/** Its place in the team, kept for it. There's nothing to open and nothing was evaluated. */
const PlannedAgent = ({ name, title, does }: { name: string; title: string; does: string }) => (
  <div className="ag-node planned">
    <AgentIcon agent={name} coming />
    <span>
      <b>{title}</b>
      <small>{does}</small>
      <small className="ag-node-score">Planned</small>
    </span>
  </div>
);

/** Who asks, at the start. */
const Asks = ({ name, does }: { name: string; does: string }) => (
  <div className="ag-person">
    <PersonIcon />
    <b>{name}</b>
    <small>{does}</small>
  </div>
);

/** Who decides, at the end. The draft only advises, and no agent can sign. */
const Decides = () => (
  <div className="ag-person decides">
    <PersonIcon signs />
    <b>Human architect</b>
    <span className="ag-decides">Independent decision</span>
    <small>Reads the draft, then decides and signs</small>
  </div>
);

/** An arrow from left to right, with what passes along it. */
const Arrow = ({ says }: { says: string }) => (
  <span className="ag-line">
    <small>{says}</small>
  </span>
);

/** How far apart the two lines run, how far down each turns, and how tall it all is. */
const [APART, DOWN, UP, TALL] = [9, 26, 58, 88];

/**
 * Two lines between the lead and each of the others: the work it hands out goes down, and what
 * they found comes back up to it. Lengths across are shares of the width, so it fits any. Agents
 * that aren't built come last in the row, and no line goes to them.
 */
function Fan({ to, row }: { to: number; row: number }) {
  const x = (at: number) => `${String(((at + 0.5) / row) * 100)}%`;
  const each = Array.from({ length: to }, (_, at) => x(at));
  const [first, last] = [x(0), x(to - 1)];
  return (
    <svg className="ag-fan" width="100%" height={TALL} aria-hidden="true">
      <g className="ag-out" transform={`translate(-${String(APART)} 0)`}>
        <line x1="50%" x2="50%" y1={0} y2={DOWN} />
        <line x1={first} x2={last} y1={DOWN} y2={DOWN} />
        {each.map((at) => (
          <g key={at}>
            <line x1={at} x2={at} y1={DOWN} y2={TALL - 6} />
            <svg x={at} y={TALL - 7} overflow="visible">
              <path d="M-4 0 H4 L0 7 Z" />
            </svg>
          </g>
        ))}
      </g>
      <g className="ag-back-up" transform={`translate(${String(APART)} 0)`}>
        {each.map((at) => (
          <line key={at} x1={at} x2={at} y1={TALL} y2={UP} />
        ))}
        <line x1={first} x2={last} y1={UP} y2={UP} />
        <line x1="50%" x2="50%" y1={UP} y2={6} />
        <svg x="50%" y={0} overflow="visible">
          <path d="M-4 7 H4 L0 0 Z" />
        </svg>
      </g>
    </svg>
  );
}

interface TeamMapProps {
  agents: AgentDetails[];
  open: AgentDetails | undefined;
  /** Someone picked it, so its details take the focus. */
  picked: boolean;
}

interface CrewProps {
  from: From;
  lead: ReactNode;
  /** Who the findings go back to. */
  leader: string;
  others: ReactNode[];
  planned: Missing;
}
/** One team at work: its lead between who asks and who signs, and the others under it. */
function Crew({ from, lead, leader, others, planned }: CrewProps) {
  return (
    <div className="ag-flow">
      <div className="ag-top">
        <Asks name={from[0]} does={from[1]} />
        <Arrow says={from[2]} />
        {lead}
        <Arrow says="Recommends" />
        <Decides />
      </div>
      <Fan to={others.length} row={others.length + planned.length} />
      <div className="ag-four">
        {others}
        {planned.map(([name, title, does]) => (
          <PlannedAgent key={name} name={name} title={title} does={does} />
        ))}
      </div>
      <ul className="ag-key" aria-label="What the lines mean">
        <li className="out">Delegates each its part</li>
        <li className="returns">Returns findings to the {leader.toLowerCase()}</li>
      </ul>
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
    const from: From = ["Project team", "Asks for it", "Asks"];
    const picture = CREWS[id] ?? { title: TEAMS[id].name, from };
    return lead ? [{ id, ...picture, lead, others: own.filter((each) => each !== lead) }] : [];
  });
  return (
    <div className="ag-team">
      <div className="ag-crews">
        {crews.map(({ id, title, from, lead, others }, at) => (
          <Panel key={id} title={title}>
            <Crew
              from={from}
              lead={node(lead)}
              leader={lead.title}
              others={others.map(node)}
              planned={missingFrom(id)}
            />
            {desk && at === 0 && (
              <section className="ag-desk" aria-label="Outside the review">
                <div>
                  <h3>Outside the review</h3>
                  <p>
                    The Desk assistant answers people&apos;s questions. It takes no part in a
                    review. It can prepare a step for someone, and only that person can confirm it.
                  </p>
                </div>
                {node(desk)}
              </section>
            )}
          </Panel>
        ))}
      </div>
      {open && <AgentAside key={open.name} agent={open} picked={picked} />}
    </div>
  );
}

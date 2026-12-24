import { Panel } from "@arch-desk/ui";
import { Server } from "lucide-react";
import type { AgentDetails, Home } from "../../api";
import { AgentFace } from "../../components/AgentFace";
import { href } from "../../route";
import { ago, day } from "../../when";
import { BUILT_IN } from "./Running";

type Facts = NonNullable<Home["administrator"]>;

/** Whether an agent is at work, with a dot. */
export const AgentState = ({ working }: { working: boolean }) => (
  <span className={working ? "ov-state on" : "ov-state"}>
    <i aria-hidden="true" />
    {working ? "Working" : "Idle"}
  </span>
);

function AgentCard({ agent, working }: { agent: AgentDetails; working: boolean }) {
  return (
    <li>
      <a className="ov-agent" href={href("agents", agent.name)}>
        <AgentFace agent={agent.name} working={working} />
        <span>
          <span className="ov-agent-top">
            <b>{agent.title}</b>
            <AgentState working={working} />
          </span>
          <small>{agent.does}</small>
        </span>
        <span className="ov-agent-foot">
          <span>{agent.score ? `Evaluated ${day(agent.score.scoredOn)}` : "Not evaluated"}</span>
          <span className="ov-agent-go">{agent.score ? "View evaluation" : "View agent"}</span>
        </span>
      </a>
    </li>
  );
}

/** What the reviewers are set to use, what's really answering, and what the evaluation was of. */
function Models({ agents, facts }: { agents: AgentDetails[]; facts: Facts }) {
  const { model, engine } = facts;
  const { ran } = model;
  const newest = agents
    .flatMap(({ score, model: { name } }) => (score ? [{ on: score.scoredOn, name }] : []))
    .toSorted((a, b) => b.on.localeCompare(a.on))[0];
  const answers = model.practice
    ? BUILT_IN
    : engine.hasModel
      ? (ran?.by ?? "No review has run yet")
      : "Nothing";
  return (
    <dl className="ov-models">
      <div>
        <dt>Configured model</dt>
        <dd>{model.names.join(", ")}</dd>
        <dd className="small">
          {!model.practice
            ? "Set for reviews"
            : model.writingHelp
              ? "Not connected for reviews"
              : "Not connected"}
        </dd>
      </div>
      <div>
        <dt>Answering reviews now</dt>
        <dd>{answers}</dd>
        <dd className="small">
          {ran ? `Last reviewer step ${ago(ran.at).toLowerCase()}` : "No review has run here yet"}
        </dd>
      </div>
      {model.practice && model.writingHelp && (
        <div>
          <dt>Helping people write now</dt>
          <dd>{model.writingHelp}</dd>
          <dd className="small">It doesn&apos;t review designs</dd>
        </div>
      )}
      <div>
        <dt>Latest evaluation</dt>
        <dd>
          <a href={href("agents", "scores")}>
            {newest ? `${newest.name}, ${day(newest.on)}` : "Not evaluated"}
          </a>
        </dd>
        {model.practice && newest && (
          <dd className="small">Doesn&apos;t cover the built-in checks</dd>
        )}
      </div>
    </dl>
  );
}

export const SystemIcon = () => (
  <span className="ov-system">
    <Server size={15} strokeWidth={1.75} aria-hidden="true" />
  </span>
);

/** How many fit beside the team. */
const SHOWN = 6;

interface TeamAtWorkProps {
  agents: AgentDetails[] | null;
  facts: Facts;
}

/** The agents, for whoever runs them. */
export function AgentTeam({ agents, facts }: TeamAtWorkProps) {
  const { working, reviews } = facts;
  const waiting = reviews.waiting
    ? `, ${String(reviews.waiting)} review${reviews.waiting === 1 ? "" : "s"} waiting`
    : "";
  return (
    <Panel
      title="AI agent team"
      className="ov-agents-panel"
      note={
        agents &&
        `${String(agents.length)} agents, ${working.length ? `${String(working.length)} working now` : "all idle"}${waiting}`
      }
      actions={
        <a className="small" href={href("agents")}>
          How they work together
        </a>
      }
    >
      <ul className="ov-agents" aria-label="AI agent team">
        {agents?.map((agent) => (
          <AgentCard key={agent.name} agent={agent} working={working.includes(agent.name)} />
        ))}
      </ul>
      {agents && <Models agents={agents} facts={facts} />}
    </Panel>
  );
}

/** What the agents did, newest first, by the design's id. What's running now is on top. */
export function AgentWork({ facts: { activity } }: { facts: Facts }) {
  return (
    <Panel title="Latest agent work" className="ov-feed-panel">
      {activity.length ? (
        <ul className="ov-feed" aria-label="Latest agent work">
          {activity.slice(0, SHOWN).map(({ agent, label, says, at, working }) => (
            <li key={`${agent} ${says} ${at}`} className={working ? "now" : undefined}>
              <AgentFace agent={agent} working={working} />
              <span>
                <b>{label}</b>
                <small>{says}</small>
              </span>
              <time dateTime={at}>{working ? "Now" : ago(at)}</time>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted small">Nothing yet. It fills up once a design is submitted.</p>
      )}
    </Panel>
  );
}

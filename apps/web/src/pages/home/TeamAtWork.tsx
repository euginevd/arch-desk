import { Panel } from "@arch-desk/ui";
import { Server } from "lucide-react";
import type { AgentDetails, Home } from "../../api";
import { AgentFace } from "../../components/AgentFace";
import { PersonIcon } from "../../components/PersonIcon";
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

/** How many fit beside the team. The audit log has the rest. */
const SHOWN = 9;

/** What the agents did, with what people did, newest first. What's running now is on top. */
function feedOf({ activity, changes }: Facts) {
  const agents = activity.map((each) => ({
    key: `${each.agent} ${each.says} ${each.at}`,
    who: each.label,
    face: <AgentFace agent={each.agent} working={each.working} />,
    says: each.says,
    at: each.at,
    working: each.working,
  }));
  const people = changes.map(({ id, by, what, at }) => ({
    key: String(id),
    who: by ?? "arch-desk",
    face: by ? <PersonIcon /> : <SystemIcon />,
    says: what,
    at,
    working: false,
  }));
  return [...agents, ...people].sort(
    (a, b) => Number(b.working) - Number(a.working) || Date.parse(b.at) - Date.parse(a.at),
  );
}

interface TeamAtWorkProps {
  agents: AgentDetails[] | null;
  facts: Facts;
  /** An address when this person can open it. */
  reach: (to: string) => string | undefined;
}

/** The agents, for whoever runs them, and what happened lately beside them. */
export function TeamAtWork({ agents, facts, reach }: TeamAtWorkProps) {
  const feed = feedOf(facts).slice(0, SHOWN);
  const { working } = facts;
  return (
    <>
      {reach(href("agents")) && (
        <Panel
          title="AI agent team"
          className="ov-agents-panel"
          note={
            agents &&
            `${String(agents.length)} agents, ${working.length ? `${String(working.length)} working now` : "all idle"}`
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
      )}
      <Panel
        title="Recent activity"
        className="ov-feed-panel"
        actions={
          reach(href("audit")) && (
            <a className="small" href={href("audit")}>
              Audit log
            </a>
          )
        }
      >
        {feed.length ? (
          <ul className="ov-feed" aria-label="Recent activity">
            {feed.map(({ key, who, face, says, at, working: now }) => (
              <li key={key} className={now ? "now" : undefined}>
                {face}
                <span>
                  <b>{who}</b>
                  <small>{says}</small>
                </span>
                <time dateTime={at}>{now ? "Now" : ago(at)}</time>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted small">Nothing yet. It fills up once a design is submitted.</p>
        )}
      </Panel>
    </>
  );
}

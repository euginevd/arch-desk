import { Panel } from "@arch-desk/ui";
import type { AgentDetails, Home } from "../../api";
import { AgentFace } from "../../components/AgentFace";
import { PersonIcon } from "../../components/PersonIcon";
import { href } from "../../route";
import { ago } from "../../when";
import { scoreWords } from "../agents/words";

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
          <span className="ov-agent-foot">
            <span className="ov-chip">{agent.model.name.replace(/^Claude /, "")}</span>
            <span className="ov-chip">v{agent.version}</span>
            <span>{scoreWords(agent.score)}</span>
          </span>
        </span>
      </a>
    </li>
  );
}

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
    face: <PersonIcon />,
    says: what,
    at,
    working: false,
  }));
  return [...agents, ...people].sort(
    (a, b) => Number(b.working) - Number(a.working) || Date.parse(b.at) - Date.parse(a.at),
  );
}

/** The agents, and what's happening now beside them. */
export function TeamAtWork({ agents, facts }: { agents: AgentDetails[] | null; facts: Facts }) {
  const feed = feedOf(facts);
  const { working } = facts;
  return (
    <>
      <Panel
        title="The agent team"
        className="ov-agents-panel"
        note={
          agents &&
          `${String(agents.length)} agents, ${working.length ? String(working.length) : "none"} working now`
        }
        actions={
          <a className="small" href={href("agents")}>
            How they work together
          </a>
        }
      >
        <ul className="ov-agents" aria-label="The agent team">
          {agents?.map((agent) => (
            <AgentCard key={agent.name} agent={agent} working={working.includes(agent.name)} />
          ))}
        </ul>
      </Panel>
      <Panel
        title="Happening now"
        className="ov-feed-panel"
        actions={
          <a className="small" href={href("audit")}>
            Audit log
          </a>
        }
      >
        {feed.length ? (
          // A list that scrolls takes focus, so a keyboard can scroll it (WCAG 2.1.1).
          // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
          <ul className="ov-feed" aria-label="Happening now" tabIndex={0}>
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
          <p className="muted small">Nothing yet. It fills up once a design is sent in.</p>
        )}
      </Panel>
    </>
  );
}

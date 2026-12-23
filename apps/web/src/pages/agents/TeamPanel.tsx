import { Badge, Panel } from "@arch-desk/ui";
import { AgentIcon } from "../../components/AgentIcon";
import type { AgentDetails, AgentTeam } from "../../api";
import { href } from "../../route";

function ScoreLine({ score }: Pick<AgentDetails, "score">) {
  if (!score) return <small>Not scored yet</small>;
  const { percent } = score.found;
  return (
    <>
      <small>
        {percent === null ? "Nothing to find" : `${String(percent)}% of problems found`}
      </small>
      {!score.passes && <Badge tone="bad">Misses a pass mark</Badge>}
      {score.last && score.last.drops.length > 0 && (
        <Badge tone="warn">Fell since {score.last.version}</Badge>
      )}
    </>
  );
}

const Row = ({ agent }: { agent: AgentDetails }) => (
  <li>
    <a className="agent-link" href={href("agents", agent.name)}>
      <AgentIcon agent={agent.name} />
      <span className="agent-what">
        <b>{agent.title}</b>
        <small>{agent.does}</small>
        <small className="agent-model">{agent.model.name}</small>
      </span>
      <span className="agent-score">
        <span className="mono">{agent.version}</span>
        <ScoreLine score={agent.score} />
      </span>
    </a>
  </li>
);

/** One team. Each agent opens its scores and earlier versions. */
export function TeamPanel({ team, canSwitch }: { team: AgentTeam; canSwitch: boolean }) {
  return (
    <Panel
      title={team.name}
      actions={
        team.state === "on" ? undefined : (
          <Badge>{team.state === "off" ? "Switched off" : "Not built yet"}</Badge>
        )
      }
    >
      <p className="muted small">{team.does}</p>
      {team.state === "off" && (
        <p className="muted small agent-none">
          Its agents show here once an administrator switches it on
          {canSwitch ? (
            <>
              {" "}
              in <a href={href("settings", "teams")}>Settings</a>
            </>
          ) : null}
          .
        </p>
      )}
      {team.agents.length > 0 && (
        <ul className="agent-rows">
          {team.agents.map((agent) => (
            <Row key={agent.name} agent={agent} />
          ))}
        </ul>
      )}
      {team.id === "assurance" && team.state === "on" && (
        <p className="muted small agent-none">
          The accuracy tests only cover design reviews for now, so these have no score.
        </p>
      )}
    </Panel>
  );
}

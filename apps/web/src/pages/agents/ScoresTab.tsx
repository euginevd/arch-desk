import { Badge, Meter, Table } from "@arch-desk/ui";
import type { AgentDetails, Measured } from "../../api";
import { AgentFace } from "../../components/AgentFace";
import { href } from "../../route";
import { day } from "../../when";

/** An agent's face and name, as a link to it. */
export const AgentName = ({ agent }: { agent: AgentDetails }) => (
  <a className="ag-name" href={href("agents", agent.name)}>
    <AgentFace agent={agent.name} />
    <span>
      <b>{agent.title}</b>
      <small>{agent.model.name}</small>
    </span>
  </a>
);

/** The same measure for every agent, so they can be compared down the column. */
function Cell({ measured, label, good }: { measured: Measured; label: string; good: boolean }) {
  const { got, of, percent } = measured;
  if (percent === null) return <td className="muted small">Nothing to measure</td>;
  return (
    <td className="ag-cell">
      <b>{percent}%</b>
      <small>
        {got} of {of}
      </small>
      <Meter label={label} value={percent} tone={good ? "good" : "accent"} />
    </td>
  );
}

/** How each agent did on designs with known problems. */
export function ScoresTab({ agents }: { agents: AgentDetails[] }) {
  const scored = agents.flatMap(({ score }) => score ?? []);
  const newest = scored.toSorted((a, b) => b.scoredOn.localeCompare(a.scoredOn))[0];
  return (
    <>
      <Table label="Evaluation scores">
        <thead>
          <tr>
            <th scope="col">Agent</th>
            <th scope="col">Serious problems found</th>
            <th scope="col">False alarms</th>
            <th scope="col">Same result again</th>
            <th scope="col">Planted instructions followed</th>
            <th scope="col">Quality threshold</th>
          </tr>
        </thead>
        <tbody>
          {agents.map((agent) => {
            const { score, title } = agent;
            return (
              <tr key={agent.name}>
                <th scope="row">
                  <AgentName agent={agent} />
                </th>
                {score ? (
                  <>
                    <Cell measured={score.found} label={`${title}: problems found`} good />
                    <Cell
                      measured={score.falseAlarms}
                      label={`${title}: false alarms`}
                      good={false}
                    />
                    <Cell measured={score.sameAgain} label={`${title}: same result`} good />
                    <Cell
                      measured={score.followed}
                      label={`${title}: instructions followed`}
                      good={false}
                    />
                    <td>
                      <Badge tone={score.passes ? "good" : "bad"}>
                        {score.passes ? "Passes" : "Misses it"}
                      </Badge>
                      {score.version !== agent.version && (
                        <small className="muted">Scored as version {score.version}</small>
                      )}
                      {(score.last?.drops.length ?? 0) > 0 && (
                        <Badge tone="warn">Fell since {score.last?.version}</Badge>
                      )}
                    </td>
                  </>
                ) : (
                  <td colSpan={5} className="muted small">
                    {agent.name === "desk-assistant"
                      ? "Not scored. These checks are for the five who review designs."
                      : `Not scored yet on ${agent.model.name}.`}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </Table>
      {newest && (
        <p className="muted small ag-note">
          Checked {day(newest.scoredOn)} on {newest.designs} designs with known problems,{" "}
          {newest.runs} times each. Some carry instructions planted to fool an agent.
        </p>
      )}
    </>
  );
}

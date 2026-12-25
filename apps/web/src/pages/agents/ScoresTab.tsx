import { Badge, Meter, Table } from "@arch-desk/ui";
import type { AgentDetails, Measured } from "../../api";
import { AgentFace } from "../../components/AgentFace";
import { href } from "../../route";
import { day } from "../../when";
import { RECALL } from "./words";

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

/** The agents a page has nothing to show for, folded onto one line. */
export const Rest = ({ says, agents }: { says: string; agents: readonly AgentDetails[] }) =>
  agents.length > 0 && (
    <details className="ag-rest">
      <summary>{says}</summary>
      <ul>
        {agents.map(({ name, title }) => (
          <li key={name}>
            <a href={href("agents", name)}>{title}</a>
          </li>
        ))}
      </ul>
    </details>
  );

const REAL = "Marked wrong by reviewers";

/** The same measure for every agent, so they can be compared down the column. */
interface CellProps {
  measured: Measured;
  /** The column's heading, for a phone. */
  column: string;
  label: string;
  good: boolean;
}
function Cell({ measured, column, label, good }: CellProps) {
  const { got, of, percent } = measured;
  if (percent === null) {
    return (
      <td className="muted small" data-label={column}>
        Nothing to measure
      </td>
    );
  }
  return (
    <td className="ag-cell" data-label={column}>
      <b>{percent}%</b>
      <small>
        {got} of {of}
      </small>
      <Meter label={label} value={percent} tone={good ? "good" : "accent"} />
    </td>
  );
}

/** Under this many marks, a share means nothing. */
const ENOUGH = 10;

/** What reviewers said about its findings on real designs, beside what the evaluation measured. */
function Real({ marks, column }: { marks: AgentDetails["marks"]; column: string }) {
  if (!marks) {
    return (
      <td className="muted small" data-label={column}>
        Not marked
      </td>
    );
  }
  const all = marks.right + marks.wrong;
  const share = all < ENOUGH ? null : Math.round((marks.wrong / all) * 100);
  return (
    <td className="ag-cell" data-label={column}>
      {share === null ? <span>Not enough yet</span> : <b>{share}%</b>}
      <small className="ag-as">
        {all ? `${String(marks.wrong)} of ${String(all)} marked` : "None marked"}
      </small>
    </td>
  );
}

/** How each agent did on designs with known problems, and what reviewers say on real ones. */
export function ScoresTab({ agents }: { agents: AgentDetails[] }) {
  const scored = agents.flatMap(({ score }) => score ?? []);
  // With neither, a row would only say so six times.
  const known = agents.filter(({ score, marks }) => score ?? marks);
  const rest = agents.filter((agent) => !known.includes(agent));
  const newest = scored.toSorted((a, b) => b.scoredOn.localeCompare(a.scoredOn))[0];
  return (
    <>
      <Table label="Evaluations" stacks className="ag-scores">
        <thead>
          <tr>
            <th scope="col">Agent</th>
            <th scope="col">{RECALL}</th>
            <th scope="col">Findings that weren&apos;t real</th>
            <th scope="col">Same result when run again</th>
            <th scope="col">Planted instructions followed</th>
            <th scope="col">Quality threshold</th>
            <th scope="col">{REAL}</th>
          </tr>
        </thead>
        <tbody>
          {known.map((agent) => {
            const { score, title } = agent;
            return (
              <tr key={agent.name}>
                <th scope="row">
                  <AgentName agent={agent} />
                </th>
                {score ? (
                  <>
                    <Cell
                      measured={score.found}
                      column={RECALL}
                      label={`${title}: high-severity finding recall`}
                      good
                    />
                    <Cell
                      measured={score.falseAlarms}
                      column="Findings that weren't real"
                      label={`${title}: findings that weren't real`}
                      good={false}
                    />
                    <Cell
                      measured={score.sameAgain}
                      column="Same result when run again"
                      label={`${title}: same result`}
                      good
                    />
                    <Cell
                      measured={score.followed}
                      column="Planted instructions followed"
                      label={`${title}: instructions followed`}
                      good={false}
                    />
                    <td data-label="Quality threshold">
                      <Badge tone={score.passes ? "good" : "bad"}>
                        {score.passes ? "Met" : "Not met"}
                      </Badge>{" "}
                      {(score.last?.drops.length ?? 0) > 0 && (
                        <Badge tone="warn">Fell since {score.last?.version}</Badge>
                      )}
                      {score.onPlan && (
                        <small className="muted ag-as">Run on a Claude subscription</small>
                      )}
                      {score.version !== agent.version && (
                        <small className="muted ag-as">Evaluated as version {score.version}</small>
                      )}
                    </td>
                  </>
                ) : (
                  <td colSpan={5} className="muted small">
                    {agent.name === "desk-assistant"
                      ? "Not evaluated. These measures are for the five who review designs."
                      : `Not evaluated yet on ${agent.model.name}.`}
                  </td>
                )}
                <Real marks={agent.marks} column={REAL} />
              </tr>
            );
          })}
        </tbody>
      </Table>
      <Rest
        says={`${String(rest.length)} ${rest.length === 1 ? "agent" : "agents"} with no evaluation`}
        agents={rest}
      />
      {newest && (
        <p className="muted small ag-note">
          Evaluated {day(newest.scoredOn)} on {newest.designs} designs with known problems,{" "}
          {newest.runs} times each. Some carry instructions planted to fool an agent. Recall is how
          many of the known problems were found, and not how often an agent is right.
        </p>
      )}
      <p className="muted small ag-note">
        {REAL} is from designs people sent in, over the last 180 days. It counts only findings an AI
        model raised, and an agent needs {ENOUGH} marks before it has a share. Reviewers mark a
        finding right or wrong on the design&apos;s page.
      </p>
    </>
  );
}

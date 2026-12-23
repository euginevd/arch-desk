import { Table } from "@arch-desk/ui";
import type { AgentDetails } from "../../api";
import { count } from "../rules/words";
import { day } from "../../when";
import { AgentName } from "./ScoresTab";

const why = (words: string) => words || "No reason was written down.";

/** The version each agent is on and what changed in it, with the ones before folded under it. */
export function VersionsTab({ agents }: { agents: AgentDetails[] }) {
  return (
    <Table label="Versions" stacks>
      <thead>
        <tr>
          <th scope="col">Agent</th>
          <th scope="col">In use</th>
          <th scope="col">What changed</th>
          <th scope="col">Released</th>
        </tr>
      </thead>
      <tbody>
        {agents.map((agent) => (
          <tr key={agent.name}>
            <th scope="row">
              <AgentName agent={agent} />
            </th>
            <td data-label="In use">
              <span className="ov-chip">v{agent.version}</span>
            </td>
            <td className="ag-why" data-label="What changed">
              {why(agent.released.why)}
              {agent.earlier.length > 0 && (
                <details>
                  <summary>
                    {count(agent.earlier.length, "earlier version")}
                    <span className="visually-hidden">, for the {agent.title}</span>
                  </summary>
                  <ol className="ag-versions">
                    {agent.earlier.map((each) => (
                      <li key={each.version}>
                        <span className="ov-chip">v{each.version}</span>
                        {each.on && <time dateTime={each.on}>{day(each.on)}</time>}
                        <p>{why(each.why)}</p>
                      </li>
                    ))}
                  </ol>
                </details>
              )}
            </td>
            <td className="ag-when" data-label="Released">
              {agent.released.on && day(agent.released.on)}
            </td>
          </tr>
        ))}
      </tbody>
    </Table>
  );
}

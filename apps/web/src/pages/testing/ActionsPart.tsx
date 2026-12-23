import { EmptyState, ErrorNotice, Table } from "@arch-desk/ui";
import { SeverityBadge } from "../../components/FindingsView";
import { RESULT_LABEL } from "../../components/SignOffView";
import type { PageProps } from "../../menu";
import { href } from "../../route";
import { useLoaded } from "../../use-loaded";
import { day } from "../../when";
import { TestingHeader } from "./TestingHeader";

/** What reviews left to do: conditions on a signed decision, and findings the architect confirmed. */
export function ActionsPart({ api, me }: PageProps) {
  const { data: rows, error } = useLoaded(api.testing.actions);
  const { data: conditions } = useLoaded(api.testing.conditions);
  return (
    <>
      <TestingHeader
        me={me}
        part="actions"
        line="What reviews left to do: each fix and condition, and who owns it."
      />
      {error && <ErrorNotice>{error}</ErrorNotice>}
      {conditions && conditions.length > 0 && (
        <Table label="Conditions">
          <thead>
            <tr>
              <th scope="col">Condition</th>
              <th scope="col">System</th>
              <th scope="col">Owner</th>
              <th scope="col">Due</th>
            </tr>
          </thead>
          <tbody>
            {conditions.map((each) => (
              <tr key={`${each.reviewId}/${each.id}`}>
                <td>
                  <span className="threat-title">
                    <a href={href("testing", "reviews", each.reviewId)}>{each.text}</a>
                  </span>
                  <span className="threat-on">A condition of {RESULT_LABEL[each.result]}</span>
                </td>
                <td>{each.systemName ?? each.systemId}</td>
                <td>{each.owner}</td>
                <td>{day(each.dueOn)}</td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      {rows?.length === 0 && conditions?.length === 0 && <EmptyState title="No actions yet." />}
      {rows && rows.length > 0 && (
        <Table label="Actions">
          <thead>
            <tr>
              <th scope="col">Severity</th>
              <th scope="col">Action</th>
              <th scope="col">System</th>
              <th scope="col">Owner</th>
              <th scope="col">Confirmed</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((each) => (
              <tr key={`${each.reviewId}/${each.id}`}>
                <td>
                  <SeverityBadge severity={each.severity} />
                </td>
                <td>
                  <span className="threat-title">
                    <a href={href("testing", "reviews", each.reviewId)}>{each.title}</a>
                  </span>
                  <span className="threat-on">{each.fix}</span>
                </td>
                <td>{each.systemName ?? each.systemId}</td>
                <td>{each.owner}</td>
                <td>{each.decidedAt && day(each.decidedAt)}</td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </>
  );
}

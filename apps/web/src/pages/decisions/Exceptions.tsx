import { Badge, LinkButton } from "@arch-desk/ui";
import { useState } from "react";
import type { Exception } from "../../api";
import { href } from "../../route";
import { day } from "../../when";
import { RuleLink } from "./RuleLink";
import { DaysLeft } from "./words";

/** The gaps a reviewer accepted for a while, the ones that run out first at the top. */
export function Exceptions({
  list,
  opensRules,
}: {
  list: readonly Exception[];
  opensRules: boolean;
}) {
  const [all, setAll] = useState(false);
  const live = list.filter((each) => each.state !== "closed");
  // The server puts the ones about to end first, then the ones that have.
  const soon = live.filter((each) => each.state !== "current");
  const later = live.length - soon.length;
  const shown = all ? live : soon;
  if (!live.length) return null;
  return (
    <section className="dec-open" aria-labelledby="exceptions">
      <div className="dec-head">
        <h2 id="exceptions">Expiring exceptions</h2>
        {soon.length > 0 && <span className="list-count">{soon.length}</span>}
        {later > 0 && (
          <LinkButton
            className="small"
            aria-expanded={all}
            onClick={() => {
              setAll(!all);
            }}
          >
            {all ? "Hide the later ones" : `Show ${String(later)} expiring later`}
          </LinkButton>
        )}
      </div>
      {shown.length ? (
        <div className="table-card">
          <table className="rows-table exceptions" aria-labelledby="exceptions">
            <thead>
              <tr>
                <th scope="col">Exception</th>
                <th scope="col">Standard</th>
                <th scope="col">Approved by</th>
                <th scope="col">Risk owner</th>
                <th scope="col">Expires</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((each) => (
                <tr key={each.id}>
                  <th scope="row">
                    <a className="row-link" href={href("decisions", each.id)}>
                      {each.title}
                    </a>
                    <small>
                      {each.id} · {each.designName} · {each.team.name}
                    </small>
                  </th>
                  <td data-label="Standard">
                    <RuleLink rule={each.rule} opens={opensRules} />
                  </td>
                  <td data-label="Approved by">{each.acceptedBy.name}</td>
                  <td data-label="Risk owner">
                    {each.riskOwner?.name ?? <span className="muted">Not assigned</span>}
                  </td>
                  <td data-label="Expires">{day(each.endsOn)}</td>
                  <td>
                    <DaysLeft exception={each} />
                    {each.fixAsked && (
                      <Badge tone="info" title={`${each.fixAsked.by} asked for it`}>
                        Fix requested
                      </Badge>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="muted small">None expire within a month.</p>
      )}
    </section>
  );
}

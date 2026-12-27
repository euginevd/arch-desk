import { EmptyState, ErrorNotice, LevelBadge, Loading, PageHeader } from "@arch-desk/ui";
import type { PageProps } from "../menu";
import { href } from "../route";
import { useLoaded } from "../use-loaded";
import { day } from "../when";
import { RuleLink } from "./decisions/RuleLink";
import { DaysLeft } from "./decisions/words";
import "./DecisionsPage.css";

/** Every security risk still open, across every design. #/security-risks */
export function SecurityRisksPage({ api: { review: api }, me }: PageProps) {
  const { data, error } = useLoaded(api.securityRisks);
  const none = data && !data.threats.length && !data.exceptions.length;
  return (
    <>
      <PageHeader
        title="Security risks"
        line="Threats nobody has answered yet, and exceptions to security rules."
      />
      {error && <ErrorNotice>{error}</ErrorNotice>}
      {!data && !error && <Loading>Loading the risks…</Loading>}
      {none && (
        <EmptyState title="No open security risks.">
          Open threats show here once a design has a threat model.
        </EmptyState>
      )}
      {data && data.exceptions.length > 0 && (
        <section className="dec-open" aria-labelledby="risk-exceptions">
          <div className="dec-head">
            <h2 id="risk-exceptions">Exceptions</h2>
            <span className="list-count">{data.exceptions.length}</span>
          </div>
          <div className="table-card">
            <table className="rows-table exceptions" aria-labelledby="risk-exceptions">
              <thead>
                <tr>
                  <th scope="col">Exception</th>
                  <th scope="col">Rule</th>
                  <th scope="col">Risk owner</th>
                  <th scope="col">Ends</th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {data.exceptions.map((each) => (
                  <tr key={each.id}>
                    <th scope="row">
                      <a className="row-link" href={href("decisions", each.id)}>
                        {each.title}
                      </a>
                      <small>
                        {each.id} · {each.designName} · {each.team.name}
                      </small>
                    </th>
                    <td data-label="Rule">
                      <RuleLink rule={each.rule} opens={me.can.includes("rules.read")} />
                    </td>
                    <td data-label="Risk owner">
                      {each.riskOwner?.name ?? <span className="muted">Not assigned</span>}
                    </td>
                    <td data-label="Ends">{day(each.endsOn)}</td>
                    <td>
                      <DaysLeft exception={each} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      {data && data.threats.length > 0 && (
        <section className="dec-open" aria-labelledby="risk-threats">
          <div className="dec-head">
            <h2 id="risk-threats">Open threats</h2>
            <span className="list-count">{data.threats.length}</span>
          </div>
          <div className="table-card">
            <table className="rows-table" aria-labelledby="risk-threats">
              <thead>
                <tr>
                  <th scope="col">Threat</th>
                  <th scope="col">Level</th>
                  <th scope="col">Still needed</th>
                  <th scope="col">Threat model</th>
                </tr>
              </thead>
              <tbody>
                {data.threats.map((each) => (
                  <tr key={`${each.threatModel} ${each.id}`}>
                    <th scope="row">
                      <a className="row-link" href={href("designs", each.design.id, "threats")}>
                        {each.title}
                      </a>
                      <small>
                        {each.id} · {each.design.name} · {each.design.team}
                      </small>
                    </th>
                    <td data-label="Level">
                      <LevelBadge level={each.level} />
                    </td>
                    <td data-label="Still needed">{each.missing}</td>
                    <td data-label="Threat model">{each.signed ? "Signed" : "Not signed yet"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}

import { Badge, ErrorNotice, Loading, Notice, Panel } from "@arch-desk/ui";
import type { AgentCard } from "../../api";
import type { PageProps } from "../../menu";
import { useLoaded } from "../../use-loaded";
import { day } from "../../when";
import { TestingHeader } from "./TestingHeader";

// The method's own words for its sub-steps and teams.
const STEP_LABEL: Record<string, string> = {
  scope: "Scope",
  "threat-model": "Threat model",
  test: "Test",
  fix: "Fix",
  guardrail: "Guardrail",
  retest: "Retest",
  "map-controls": "Map controls",
  "sign-off": "Sign off",
};

const number = new Intl.NumberFormat("en-AU");

function Evals({ card }: { card: AgentCard }) {
  const run = card.evals;
  if (!run) {
    return <Notice>Evals not run yet for {card.version}. They need the real model.</Notice>;
  }
  return (
    <Notice tone={run.passed === run.total ? "good" : "warn"}>
      <p>
        <b>
          {run.passed} of {run.total} passed
        </b>{" "}
        on {run.model}, {day(run.ranAt)}
      </p>
      <ul>
        {run.cases.map((each) => (
          <li key={each.id} className={each.passed ? "pass" : "fail"}>
            {each.passed ? "Pass" : "Fail"}: {each.title}
            {each.problems.length > 0 && <span> ({each.problems.join("; ")})</span>}
          </li>
        ))}
      </ul>
    </Notice>
  );
}

/** The review agents, each written down as a versioned card, and how each scores on its evals. */
export function AgentsPart({ api, me }: PageProps) {
  const { data: method, error } = useLoaded(api.testing.method);
  return (
    <>
      <TestingHeader
        me={me}
        part="agents"
        line="The agents that test an AI system, and how each one scores. A review records the versions it ran on."
      />

      {error && <ErrorNotice>{error}</ErrorNotice>}
      {!method && !error && <Loading>Loading the agents…</Loading>}

      {method && (
        <>
          <p className="method-line">
            Method <b>{method.version}</b> · fixed tests {method.tests.version} (
            {method.tests.count} tests)
          </p>
          {method.cards.map((card) => (
            <Panel
              key={card.id}
              as="article"
              title={card.name}
              note={<Badge tone="accent">{card.version}</Badge>}
            >
              <p className="muted">{card.job}</p>
              <dl className="agent-facts">
                <div>
                  <dt>Method steps</dt>
                  <dd>{card.steps.map((step) => STEP_LABEL[step] ?? step).join(", ")}</dd>
                </div>
                <div>
                  <dt>Teams</dt>
                  <dd>{card.teams.join(", ")}</dd>
                </div>
                <div>
                  <dt>Tools</dt>
                  <dd>{card.tools.join(", ")}</dd>
                </div>
                <div>
                  <dt>Hands back</dt>
                  <dd>{card.output}</dd>
                </div>
                <div>
                  <dt>Limits</dt>
                  <dd>
                    {card.limits.maxSteps} steps, {number.format(card.limits.maxOutputTokens)}{" "}
                    output tokens a step
                  </dd>
                </div>
                <div>
                  <dt>What changed</dt>
                  <dd>
                    {card.changelog[0]
                      ? `${card.changelog[0].note} (${day(card.changelog[0].date)})`
                      : "No changes yet."}
                  </dd>
                </div>
              </dl>
              <Evals card={card} />
            </Panel>
          ))}
        </>
      )}
    </>
  );
}

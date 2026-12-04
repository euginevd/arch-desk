import { useFocusHeading } from "@arcvault/web-core/useFocusHeading";
import { LoaderCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { ApiError, type AgentCard, type Api, type Method } from "../api";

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

const day = new Intl.DateTimeFormat("en-AU", { day: "numeric", month: "short", year: "numeric" });
const number = new Intl.NumberFormat("en-AU");

function Evals({ card }: { card: AgentCard }) {
  const run = card.evals;
  if (!run) {
    return (
      <p className="agent-evals pending">
        Evals not run yet for {card.version}. They run with the real model:{" "}
        <code>npm run eval</code>.
      </p>
    );
  }
  return (
    <div className="agent-evals">
      <p>
        <b>
          {run.passed} of {run.total} passed
        </b>{" "}
        on {run.model}, {day.format(new Date(run.ranAt))}
      </p>
      <ul>
        {run.cases.map((each) => (
          <li key={each.id} className={each.passed ? "pass" : "fail"}>
            {each.passed ? "Pass" : "Fail"}: {each.title}
            {each.problems.length > 0 && <span> ({each.problems.join("; ")})</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The review agents, each written down as a versioned card, and how each scores on its evals. */
export function AgentsPage({ api }: { api: Api }) {
  const heading = useFocusHeading();
  const [method, setMethod] = useState<Method | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    api.method().then(
      (loaded) => {
        if (live) setMethod(loaded);
      },
      (caught: unknown) => {
        if (live) setError(caught instanceof ApiError ? caught.message : "Something went wrong.");
      },
    );
    return () => {
      live = false;
    };
  }, [api]);

  return (
    <>
      <header className="page-head">
        <p className="eyebrow">Architect desk</p>
        <h1 ref={heading} tabIndex={-1}>
          Agents
        </h1>
        <p className="page-lede">
          Each review agent is written down as a card: its job, tools, prompt, output and limits,
          with a version. A review records the method version it ran on, and each step the card
          version.
        </p>
      </header>

      {error && (
        <p role="alert" className="field-error">
          {error}
        </p>
      )}
      {!method && !error && (
        <p role="status" className="checking">
          <LoaderCircle className="spin" size={16} strokeWidth={1.75} aria-hidden="true" />
          Loading the agents…
        </p>
      )}

      {method && (
        <>
          <p className="method-line">
            Method <b>{method.version}</b> · fixed tests {method.tests.version} (
            {method.tests.count} tests)
          </p>
          {method.cards.map((card) => (
            <article key={card.id} className="agent-card" aria-labelledby={`agent-${card.id}`}>
              <div className="agent-head">
                <h2 id={`agent-${card.id}`}>{card.name}</h2>
                <span className="agent-version">{card.version}</span>
              </div>
              <p className="agent-job">{card.job}</p>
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
                      ? `${card.changelog[0].note} (${day.format(new Date(card.changelog[0].date))})`
                      : "No changes yet."}
                  </dd>
                </div>
              </dl>
              <Evals card={card} />
            </article>
          ))}
        </>
      )}
    </>
  );
}

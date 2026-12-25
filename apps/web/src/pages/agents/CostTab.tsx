import { ErrorNotice, Loading, Meter, Panel } from "@arch-desk/ui";
import type { AgentDetails, Budget } from "../../api";
import { AgentFace } from "../../components/AgentFace";
import { href } from "../../route";
import { useLoaded } from "../../use-loaded";
import { day } from "../../when";
import { usd } from "../settings/money";
import { TONE, WORK } from "../settings/work-kinds";
import { Rest } from "./ScoresTab";
import { spoken } from "./words";

const calls = (n: number) => `${n.toLocaleString("en-AU")} call${n === 1 ? "" : "s"}`;

function Spend({ agents, budget }: { agents: AgentDetails[]; budget: Budget }) {
  const { spentUsd, monthlyUsd, spentOn, spentBy, unpricedTokens, waiting, until, reviews } =
    budget;
  const most = Math.max(...spentBy.map((each) => each.usd), 0);
  const kinds = Object.entries(spentOn).sort(([, a], [, b]) => b - a);
  const ran = (name: string) => spentBy.find((each) => each.agent === name);
  const idle = agents.filter(({ name }) => !ran(name));
  const rows = [
    ...agents.flatMap(({ name, title }) => {
      const spent = ran(name);
      return spent ? [{ name, title, spent }] : [];
    }),
    ...spentBy
      .filter((each) => !agents.some((agent) => agent.name === each.agent))
      .map((spent) => ({
        name: spent.agent ?? "other",
        title: spent.agent ? spoken(spent.agent) : "Other calls",
        spent,
      })),
  ].sort((a, b) => b.spent.usd - a.spent.usd);
  return (
    <>
      <div className="ag-figures">
        <div>
          <span>This month</span>
          <b>{usd(spentUsd)}</b>
          {monthlyUsd !== null && (
            <Meter
              label="Budget used"
              value={spentUsd}
              max={monthlyUsd}
              tone={TONE[budget.state]}
            />
          )}
          <small>{`Starts again on ${day(until.slice(0, 10))}`}</small>
        </div>
        <div>
          <span>Cost per review</span>
          {reviews.averageUsd === null ? (
            <b className="none">None yet</b>
          ) : (
            <b>{usd(reviews.averageUsd)}</b>
          )}
          <small>
            {reviews.averageUsd === null || reviews.mostUsd === null
              ? "No review has finished on an AI model this month"
              : `Average of ${String(reviews.count)} this month. The dearest was ${usd(reviews.mostUsd)}`}
          </small>
        </div>
        <div>
          <span>Monthly limit</span>
          <b>{monthlyUsd === null ? "None" : usd(monthlyUsd)}</b>
          <small>
            <a href={href("settings", "model")}>
              {monthlyUsd === null ? "Set a limit" : "Change the limit"}
            </a>
          </small>
        </div>
        <div>
          <span>Waiting for the budget</span>
          <b>{waiting}</b>
          <small>{waiting === 1 ? "new review" : "new reviews"}</small>
        </div>
      </div>
      <div className="ag-spend">
        <Panel title="By agent" note="This month">
          {rows.length === 0 && <p className="muted small">No agent has run this month.</p>}
          <ul className="ag-bars" aria-label="Spend by agent">
            {rows.map(({ name, title, spent }) => (
              <li key={name}>
                <AgentFace agent={name} />
                <span>
                  <b>{title}</b>
                  <small>{calls(spent.calls)}</small>
                </span>
                <Meter label={`${title}'s spend`} value={spent.usd} max={most || 1} />
                <span className="ag-usd">{usd(spent.usd)}</span>
              </li>
            ))}
          </ul>
          <Rest
            says={`${String(idle.length)} ${idle.length === 1 ? "agent" : "agents"} with no calls`}
            agents={idle}
          />
        </Panel>
        <Panel title="By kind of work" note="This month">
          {kinds.length ? (
            <ul className="ag-bars plain" aria-label="Spend by kind of work">
              {kinds.map(([kind, spent]) => (
                <li key={kind}>
                  <span>
                    <b>{WORK[kind] ?? kind}</b>
                  </span>
                  <span className="ag-usd">{usd(spent)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted small">No agent has run this month.</p>
          )}
          {unpricedTokens > 0 && (
            <p className="muted small ag-note">
              Another {unpricedTokens.toLocaleString("en-AU")} tokens ran on a model with no price
              here, so they aren&apos;t counted.
            </p>
          )}
        </Panel>
      </div>
    </>
  );
}

/** What the agents have spent this month. The limit itself is in Settings. */
export function CostTab({ agents, load }: { agents: AgentDetails[]; load: () => Promise<Budget> }) {
  const { data, error } = useLoaded(load);
  if (error) return <ErrorNotice>{error}</ErrorNotice>;
  if (!data) return <Loading>Adding it up…</Loading>;
  return <Spend agents={agents} budget={data} />;
}

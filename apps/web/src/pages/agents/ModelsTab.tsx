import { ErrorNotice, Loading, Panel, Table } from "@arch-desk/ui";
import { Check } from "lucide-react";
import type { Comparison, Part } from "../../api";
import { AgentFace } from "../../components/AgentFace";
import { useLoaded } from "../../use-loaded";
import { day } from "../../when";
import { usd } from "../settings/money";

type Model = Comparison["models"][number];

const percent = (value: number) => `${String(Math.round(value * 100))}%`;
const share = ({ got, of }: Part) => (of ? got / of : 0);
const count = ({ got, of }: Part) => `${String(got)} of ${String(of)}`;

const WORDS = ["none", "one", "two", "three", "four", "five"];

/** Such as "Sonnet 5.6 for four agents, Haiku 5.5 for one". The one most agents get comes first. */
const picks = (models: Model[]): string =>
  models
    .map(({ name, agents }) => ({ name, n: agents.filter((each) => each.recommended).length }))
    .filter(({ n }) => n > 0)
    .sort((a, b) => b.n - a.n)
    .map(
      ({ name, n }, i) =>
        `${name} for ${WORDS[n] ?? String(n)}${i ? "" : n === 1 ? " agent" : " agents"}`,
    )
    .join(", ");

function Scorecard({ models, bar }: Comparison) {
  return (
    <Table label="False alarms, by agent and model" stacks className="ev-card">
      <thead>
        <tr>
          <th scope="col">False alarms</th>
          {models.map(({ id, name }) => (
            <th scope="col" key={id}>
              {name}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {models[0]?.agents.map(({ name, title, lead }) => (
          <tr key={name}>
            <th scope="row">
              <span className="ag-name">
                <AgentFace agent={name} />
                <span>
                  <b>{title}</b>
                  {lead && <small>Problems listed twice</small>}
                </span>
              </span>
            </th>
            {models.map((model) => {
              const result = model.agents.find((each) => each.name === name);
              if (!result) return <td key={model.id} />;
              const { recommended, clears, falseAlarms } = result;
              return (
                <td
                  key={model.id}
                  className={recommended ? "ev-pick" : undefined}
                  data-label={model.name}
                >
                  <b className={clears ? undefined : "ev-over"}>{percent(share(falseAlarms))}</b>
                  {recommended && (
                    <span>
                      <Check size={14} aria-hidden="true" /> Picked
                    </span>
                  )}
                  {!clears && <span>Over {percent(bar.falseAlarms)}</span>}
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr>
          <th scope="row">Good designs approved</th>
          {models.map(({ id, name, cleanApproved }) => (
            <td key={id} data-label={name}>
              {count(cleanApproved)}
            </td>
          ))}
        </tr>
        <tr>
          <th scope="row">Cost of one review</th>
          {models.map(({ id, name, usdPerReview }) => (
            <td key={id} data-label={name}>
              {usd(usdPerReview)}
            </td>
          ))}
        </tr>
      </tfoot>
    </Table>
  );
}

function Compared({ data }: { data: Comparison }) {
  const { models, bar, designs, problems, rules, limits, testedOn } = data;
  const dearest = models.toSorted((a, b) => b.usdPerReview - a.usdPerReview)[0]?.name ?? "";
  const most = percent(bar.falseAlarms);
  return (
    <>
      <Panel className="ev-main" label="The recommended models">
        <p className="ev-verdict">{picks(models)}</p>
        <p className="ev-basis">
          Each model reviewed the same {designs} designs against {rules} rules. All of them found
          all {problems} planted problems, so false alarms and cost decide.
        </p>
        <Scorecard {...data} />
      </Panel>
      <div className="ev-rules">
        <Panel title="How we pick">
          <p>
            The cheapest model that finds the serious problems and keeps false alarms to {most} or
            less. Each agent is judged by itself.
          </p>
        </Panel>
        <Panel title={`When we'd use ${dearest}`}>
          <p>
            When an agent&apos;s own model misses a serious problem or goes over {most}, and{" "}
            {dearest} doesn&apos;t. Only that agent moves.
          </p>
        </Panel>
        <Panel title="When we test again">
          <p>
            When an agent changes or a new model comes out. In between, reviewers mark findings
            right or wrong, and what was missed becomes a new test.
          </p>
        </Panel>
      </div>
      <p className="muted small ag-note">
        These are our picks. The model in use is set on the AI model page. Tested {day(testedOn)}.{" "}
        {limits.join(" ")}
      </p>
    </>
  );
}

/** How the AI models compared on the same designs, and which one that recommends for each agent. */
export function ModelsTab({ load }: { load: () => Promise<Comparison> }) {
  const { data, error } = useLoaded(load);
  if (error) return <ErrorNotice>{error}</ErrorNotice>;
  if (!data) return <Loading>Loading the results…</Loading>;
  return <Compared data={data} />;
}

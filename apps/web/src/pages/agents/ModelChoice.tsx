import { ErrorNotice, Loading } from "@arch-desk/ui";
import type { Comparison, Part } from "../../api";
import { inWords } from "../../review-words";
import { useLoaded } from "../../use-loaded";
import { href } from "../../route";
import { day } from "../../when";
import { usd } from "../settings/money";

const percent = (value: number) => `${String(Math.round(value * 100))}%`;
const share = ({ got, of }: Part) => (of ? got / of : 0);

/** Every agent on every model, with the pick down one column. */
function Results({ models, bar }: Comparison) {
  const pick = (chosen: boolean) => (chosen ? "ev-pick" : undefined);
  return (
    <table className="ev-grid">
      <caption>
        False alarms, by agent and model. {percent(bar.falseAlarms)} is the most allowed.
      </caption>
      <thead>
        <tr>
          <td />
          {models.map(({ id, name, recommended }) => (
            <th scope="col" key={id} className={pick(recommended)}>
              {name}
              {recommended && <span className="visually-hidden">, our pick</span>}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {models[0]?.agents.map(({ name, title }) => (
          <tr key={name}>
            <th scope="row">{title}</th>
            {models.map(({ id, agents, recommended }) => {
              const result = agents.find((each) => each.name === name);
              return (
                <td key={id} className={pick(recommended)}>
                  {result && (
                    <span className={result.clears ? undefined : "ev-over"}>
                      {percent(share(result.falseAlarms))}
                      {!result.clears && <span className="visually-hidden">, too many</span>}
                    </span>
                  )}
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr>
          <th scope="row">Good designs approved</th>
          {models.map(({ id, cleanApproved: { got, of }, recommended }) => (
            <td key={id} className={pick(recommended)}>
              {got} of {of}
            </td>
          ))}
        </tr>
        <tr>
          <th scope="row">Cost of one review</th>
          {models.map(({ id, usdPerReview, recommended }) => (
            <td key={id} className={pick(recommended)}>
              {usd(usdPerReview)}
            </td>
          ))}
        </tr>
      </tfoot>
    </table>
  );
}

/** How the AI models compared on the same designs, and the one that's right for every agent. */
export function ModelChoice({ load }: { load: () => Promise<Comparison> }) {
  const { data, error } = useLoaded(load);
  if (error) return <ErrorNotice>{error}</ErrorNotice>;
  if (!data) return <Loading>Loading the results…</Loading>;
  const { models, bar, designs, problems, limits, testedOn } = data;
  const pick = models.find((each) => each.recommended);
  const most = percent(bar.falseAlarms);
  const agents = inWords(models[0]?.agents.length ?? 0, "AI reviewer");
  return (
    <section className="ink-panel ev" aria-label="Model choice">
      <div className="ev-says">
        <h2>
          {pick ? `${pick.name} for every AI reviewer` : "No model suits every AI reviewer yet"}
        </h2>
        <p>
          {pick
            ? `It's the cheapest model that keeps false alarms to ${most} or less for all ${agents}.`
            : `None of them keeps false alarms to ${most} or less for all ${agents}.`}{" "}
          Every model found all {problems} planted problems in {designs} designs, so false alarms
          and cost decide.
        </p>
        <p>
          The one in use is set in <a href={href("settings", "model")}>AI model</a>.
        </p>
        <details className="ev-how">
          <summary>What this can&apos;t tell you</summary>
          <ul>
            {limits.map((each) => (
              <li key={each}>{each}</li>
            ))}
            <li>For the chief reviewer, a false alarm is a problem listed twice.</li>
            <li>
              Tested {day(testedOn)}. We test again when an agent changes or a new model comes out.
            </li>
          </ul>
        </details>
      </div>
      <Results {...data} />
    </section>
  );
}

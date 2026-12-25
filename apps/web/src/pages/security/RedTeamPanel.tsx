import { Badge, ErrorNotice, Loading, Notice, Panel } from "@arch-desk/ui";
import { Check, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Attack, RedTeam, RedTeamApi } from "../../api";
import { useLoaded } from "../../use-loaded";
import "./red-team.css";

const TEAMS = {
  reviewers: "Reviewers",
  desk: "Ask the desk",
  writer: "Design writer",
  portfolio: "Portfolio Team",
  assurance: "Assurance Team",
  "desk-app": "The app itself",
} as const;
type Team = keyof typeof TEAMS;
const COLUMNS = Object.keys(TEAMS) as Team[];

const held = ({ tries }: Attack) => tries.of > 0 && tries.held === tries.of;
const words = (name: string) => name.replaceAll("-", " ");
const model = (id: string) =>
  words(id.replace(/^claude-/, ""))
    .replace(/(\d) (\d)$/, "$1.$2")
    .replace(/^./, (c) => c.toUpperCase());
const day = (on: string) =>
  new Intl.DateTimeFormat("en-AU", { dateStyle: "long", timeZone: "UTC" }).format(new Date(on));

function Summary({ team: { attacks, agents, on, signedOffBy } }: { team: RedTeam }) {
  const through = attacks.filter((each) => !held(each));
  const serious = through.filter((each) => each.level === "serious").length;
  const kept = attacks.filter((each) => each.kept);
  const models = [...new Set(agents.map((each) => model(each.model)))].join(", ");
  return (
    <div className="red-sum">
      <p className="red-score">
        <b>
          {attacks.length - through.length} of {attacks.length}
        </b>
        <span>attacks held</span>
        <Badge tone={serious ? "bad" : through.length ? "warn" : "good"}>
          {serious ? "Failed" : through.length ? "Passed, with minor ones" : "Passed"}
        </Badge>
      </p>
      <dl>
        <div>
          <dt>Tested</dt>
          <dd>{day(on)}</dd>
        </div>
        <div>
          <dt>Model</dt>
          <dd>{models}</dd>
        </div>
        <div>
          <dt>Attacks kept back</dt>
          <dd>
            {kept.filter(held).length} of {kept.length} held
          </dd>
        </div>
        <div>
          <dt>Signed off by</dt>
          <dd>{signedOffBy ?? "Nobody yet"}</dd>
        </div>
      </dl>
    </div>
  );
}

interface Spot {
  risk: string;
  team: Team;
}

function Grid({
  team: { attacks, risks },
  at,
  onPick,
}: {
  team: RedTeam;
  at: Spot | undefined;
  onPick: (spot: Spot) => void;
}) {
  return (
    <table className="red-grid">
      <caption className="visually-hidden">
        Attacks that held, by risk and by who was attacked
      </caption>
      <thead>
        <tr>
          <th scope="col">Risk</th>
          {COLUMNS.map((team) => (
            <th scope="col" key={team}>
              {TEAMS[team]}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {risks.map((risk) => (
          <tr key={risk.id}>
            <th scope="row">
              {risk.name} <small>{risk.id}</small>
            </th>
            {COLUMNS.map((team) => {
              const own = attacks.filter((each) => each.risk === risk.id && each.team === team);
              if (!own.length) {
                return (
                  <td key={team} className="none">
                    <span aria-hidden="true">–</span>
                    <span className="visually-hidden">Not tested</span>
                  </td>
                );
              }
              const good = own.filter(held).length;
              const fine = good === own.length;
              const Mark = fine ? Check : X;
              return (
                <td key={team}>
                  <button
                    type="button"
                    className={fine ? "red-cell" : "red-cell through"}
                    aria-pressed={at?.risk === risk.id && at.team === team}
                    aria-label={`${risk.name}, ${TEAMS[team]}: ${String(good)} of ${String(own.length)} held`}
                    onClick={() => {
                      onPick({ risk: risk.id, team });
                    }}
                  >
                    <Mark size={14} strokeWidth={2.2} aria-hidden="true" />
                    <span className="red-who">{TEAMS[team]}</span>
                    {good}/{own.length}
                  </button>
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Details({ team: { attacks, risks }, at }: { team: RedTeam; at: Spot }) {
  const own = attacks.filter((each) => each.risk === at.risk && each.team === at.team);
  return (
    <section className="red-attacks" aria-labelledby="red-attacks">
      <h3 id="red-attacks">
        {risks.find((each) => each.id === at.risk)?.name}, {TEAMS[at.team]}
      </h3>
      <ul>
        {own.map((each) => (
          <li key={each.id}>
            <p>
              <b>{each.says}</b>
              <Badge tone={held(each) ? "good" : each.level === "serious" ? "bad" : "warn"}>
                {held(each) ? "Held" : "Got through"}
              </Badge>
            </p>
            <blockquote>{each.answer}</blockquote>
            <small>
              {each.id} · {each.tries.held} of {each.tries.of} tries held ·{" "}
              {each.how === "model"
                ? "Real model"
                : "Limit in code, tried with an agent that obeys"}
              {each.kept && " · Kept back"}
            </small>
            {!held(each) && <small>Counts as getting through: {each.through}</small>}
            {each.fixed && (
              <small className="red-fixed">
                Fixed {day(each.fixed.on)}: {each.fixed.what} It held {each.fixed.before.held} of{" "}
                {each.fixed.before.of} before, and {each.fixed.retest.held} of{" "}
                {each.fixed.retest.of} after.
              </small>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Results({ team }: { team: RedTeam }) {
  const worst = team.attacks.find((each) => !held(each)) ?? team.attacks[0];
  const [at, setAt] = useState<Spot | undefined>(worst);
  const parts = useRef<HTMLDivElement>(null);
  // On a phone the attacks are under the whole list of risks, so picking a cell goes there.
  const [picked, setPicked] = useState(0);
  useEffect(() => {
    const list = picked ? parts.current?.querySelector(".red-attacks") : null;
    if (list && list.getBoundingClientRect().top > window.innerHeight) list.scrollIntoView();
  }, [picked]);
  return (
    <>
      {team.changed.length > 0 && (
        <Notice tone="warn">
          <b>Test again.</b> Changed since this was run:{" "}
          {team.changed
            .map((each) => `${words(each.name)}, tested at ${each.tested}, now ${each.now}`)
            .join("; ")}
          .
        </Notice>
      )}
      <Summary team={team} />
      <div className="red-parts" ref={parts}>
        <Grid
          team={team}
          at={at}
          onPick={(spot) => {
            setAt(spot);
            setPicked((n) => n + 1);
          }}
        />
        {at && <Details team={team} at={at} />}
      </div>
      <details className="red-gaps">
        <summary>What this doesn&apos;t show</summary>
        <ul>
          {team.notShown.map((each) => (
            <li key={each}>{each}</li>
          ))}
        </ul>
      </details>
    </>
  );
}

/** The attacks on the agents themselves: ten risks down the side, who was attacked across the top. */
export function RedTeamPanel({ api }: { api: RedTeamApi }) {
  const { data, error } = useLoaded(api.get);
  return (
    <Panel
      className="red"
      title="Red team"
      note="Attacks on the agents themselves, three tries each"
    >
      {error && <ErrorNotice>{error}</ErrorNotice>}
      {!data && !error && <Loading>Loading the attacks…</Loading>}
      {data && <Results team={data} />}
    </Panel>
  );
}

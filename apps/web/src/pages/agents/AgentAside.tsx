import { Badge, Notice, Panel } from "@arch-desk/ui";
import { type ReactNode, useEffect, useRef } from "react";
import type { AgentDetails } from "../../api";
import { AgentFace } from "../../components/AgentFace";
import { href } from "../../route";
import { day } from "../../when";
import { Markdown } from "../design/Markdown";
import { MEASURES, said, spoken } from "./words";

const Part = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="ag-part">
    <h3>{title}</h3>
    {children}
  </section>
);

const Chips = ({ names }: { names: readonly string[] }) => (
  <ul className="ag-chips">
    {names.map((name) => (
      <li key={name}>{spoken(name)}</li>
    ))}
  </ul>
);

function Score({ agent: { score, model, version, made } }: { agent: AgentDetails }) {
  if (!score) return <p className="muted small">Not scored yet on {model.name}.</p>;
  return (
    <>
      <p className="ag-score">
        <b>{score.found.percent === null ? "None" : `${String(score.found.percent)}%`}</b>
        {score.found.percent === null
          ? "There were no serious problems to find"
          : `of serious problems found, ${String(score.found.got)} of ${String(score.found.of)}`}
      </p>
      {score.version !== version && (
        <p className="muted small">Scored as version {score.version}.</p>
      )}
      {made && made.jobs.length > 0 && (
        <p className="muted small">
          Not scored yet at its other work: {made.jobs.map(spoken).join(", ").toLowerCase()}.
        </p>
      )}
      {(score.misses.length > 0 || (score.last?.drops.length ?? 0) > 0) && (
        <Notice tone={score.misses.length ? "bad" : "warn"}>
          <ul className="bullets">
            {[...score.misses, ...(score.last?.drops ?? [])].map((each) => (
              <li key={each}>{each}</li>
            ))}
          </ul>
        </Notice>
      )}
      <details>
        <summary>Every measure</summary>
        <dl className="ag-facts">
          {MEASURES.map(({ key, label, counts }) => (
            <div key={key}>
              <dt>{label}</dt>
              <dd>{said(score[key], counts)}</dd>
            </div>
          ))}
        </dl>
      </details>
    </>
  );
}

/** One agent: its score, what it can use, its limits, and why each version was released. */
export function AgentAside({ agent, picked }: { agent: AgentDetails; picked: boolean }) {
  const { made } = agent;
  const box = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (picked) box.current?.focus();
  }, [picked]);
  const versions = [{ version: agent.version, ...agent.released }, ...agent.earlier];
  return (
    <Panel label={agent.title} className="ag-aside">
      <header className="ag-aside-head">
        <AgentFace agent={agent.name} />
        <div>
          <h2 ref={box} tabIndex={-1}>
            {agent.title}
          </h2>
          <p>
            {agent.model.name}, version {agent.version}
          </p>
        </div>
      </header>
      <Part title="Score">
        <Score agent={agent} />
      </Part>
      {made && (
        <>
          <Part title="Can use">
            {made.tools.length ? (
              <Chips names={made.tools} />
            ) : (
              <p className="small">No tools. It only reads what it&apos;s handed.</p>
            )}
          </Part>
          <Part title="Reads">
            <Chips names={made.reads} />
          </Part>
          <Part title="Stops at">
            <p className="small">
              {made.limits.steps} steps, {made.limits.minutes} minutes or{" "}
              {made.limits.totalTokens.toLocaleString("en-AU")} tokens
            </p>
          </Part>
          <Part title="Skills">
            <ul className="ag-skills">
              {made.skills.map(({ name, description }) => (
                <li key={name}>
                  <b>{spoken(name)}</b>
                  <small>{description}</small>
                </li>
              ))}
            </ul>
          </Part>
          <Part title="Instructions">
            <details>
              <summary>Read what it&apos;s told</summary>
              <div className="ag-persona">
                <Markdown text={made.persona} />
              </div>
            </details>
          </Part>
        </>
      )}
      <Part title="Versions">
        <ol className="ag-versions" aria-label="Versions, newest first">
          {versions.map(({ version, on, why }, at) => (
            <li key={version}>
              <span className="ov-chip">v{version}</span>
              {at === 0 && <Badge tone="good">In use</Badge>}
              {on && <time dateTime={on}>{day(on)}</time>}
              <p>{why || "No reason was written down."}</p>
            </li>
          ))}
        </ol>
      </Part>
      <a className="small ag-back" href={href("agents", "scores")}>
        Compare every agent
      </a>
    </Panel>
  );
}

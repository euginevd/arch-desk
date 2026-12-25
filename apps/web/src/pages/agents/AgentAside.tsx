import { Badge, Notice, Panel } from "@arch-desk/ui";
import { type ReactNode, useEffect, useRef } from "react";
import type { AgentDetails } from "../../api";
import { AgentFace } from "../../components/AgentFace";
import { href } from "../../route";
import { day, when } from "../../when";
import { Markdown } from "../design/Markdown";
import { MEASURES, RECALL, said, spoken } from "./words";

const Part = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="ag-part">
    <h3>{title}</h3>
    {children}
  </section>
);

/** A part that stays shut until it's wanted, so the measures and limits are what's seen first. */
const Fold = ({ title, children }: { title: string; children: ReactNode }) => (
  <details className="ag-fold">
    <summary>
      <h3>{title}</h3>
    </summary>
    <div>{children}</div>
  </details>
);

const Chips = ({ names }: { names: readonly string[] }) => (
  <ul className="ag-chips">
    {names.map((name) => (
      <li key={name}>{spoken(name)}</li>
    ))}
  </ul>
);

/** What was measured, on what, when and for which version. It never stands for accuracy overall. */
function Evaluation({ agent: { score, model, version, made } }: { agent: AgentDetails }) {
  if (!score) {
    return (
      <Part title="Evaluation">
        <p className="ag-score">
          <b className="none">Not evaluated</b>
        </p>
        <p className="muted small">Nothing has been measured for it on {model.name}.</p>
      </Part>
    );
  }
  const { found, falseAlarms } = score;
  return (
    <Part title={RECALL}>
      <p className="ag-score">
        <b>{found.percent === null ? "None" : `${String(found.percent)}%`}</b>
        {found.percent === null
          ? "There were no high-severity problems to find"
          : `${String(found.got)} of ${String(found.of)} known problems found`}
      </p>
      <dl className="ag-facts two">
        <div>
          <dt>Scope</dt>
          <dd>
            {score.designs} designs with known problems,{" "}
            {score.runs === 1 ? "once" : `${String(score.runs)} times`} each
          </dd>
        </div>
        <div>
          <dt>Evaluated</dt>
          <dd>{day(score.scoredOn)}</dd>
        </div>
        <div>
          <dt>Version</dt>
          <dd>
            {score.version}
            {score.version !== version && `. ${version} reviews designs the same way`}
          </dd>
        </div>
        <div>
          <dt>Model</dt>
          <dd>{model.name}</dd>
        </div>
      </dl>
      <p className="muted small">
        Recall is only how many of the known problems it found.
        {falseAlarms.percent !== null &&
          ` ${String(falseAlarms.got)} of its ${String(falseAlarms.of)} findings weren't a real problem.`}
      </p>
      {made && made.jobs.length > 0 && (
        <p className="muted small">
          Not evaluated yet at its other work: {made.jobs.map(spoken).join(", ").toLowerCase()}.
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
    </Part>
  );
}

/** Each limit, and what it counts. Code stops the run at each one (run-agent.ts in the engine). */
function Limits({ limits }: { limits: NonNullable<AgentDetails["made"]>["limits"] }) {
  const n = (value: number) => value.toLocaleString("en-AU");
  return (
    <>
      <dl className="ag-facts two">
        <div>
          <dt>Tokens in one run</dt>
          <dd>{n(limits.totalTokens)}</dd>
        </div>
        <div>
          <dt>Written in one step</dt>
          <dd>{n(limits.outputTokens)} tokens</dd>
        </div>
        <div>
          <dt>Steps in one run</dt>
          <dd>{limits.steps}</dd>
        </div>
        <div>
          <dt>Time for one run</dt>
          <dd>{limits.minutes} minutes</dd>
        </div>
      </dl>
      <p className="muted small">
        <Badge tone="good">Enforced</Badge> The engine stops the run at whichever comes first. The
        token limit adds up everything it reads and writes across the steps of one run.
      </p>
    </>
  );
}

/** What its newest step in a review really used, from that review's record. */
function LastRun({
  ran,
  agent: { score, model },
}: {
  ran: NonNullable<AgentDetails["ran"]>;
  agent: AgentDetails;
}) {
  return (
    <dl className="ag-facts two">
      <div>
        <dt>Answered by</dt>
        <dd>{ran.model}</dd>
      </div>
      <div>
        <dt>Review</dt>
        <dd>
          {ran.design} version {ran.designVersion}
        </dd>
      </div>
      <div>
        <dt>Instructions and skills</dt>
        <dd>As in version {ran.version}</dd>
      </div>
      <div>
        <dt>Standards</dt>
        <dd>{ran.standards === null ? "Not recorded" : `Version ${String(ran.standards)}`}</dd>
      </div>
      <div>
        <dt>Finished</dt>
        <dd>{when(ran.at)}</dd>
      </div>
      <div>
        <dt>Evaluation</dt>
        <dd>
          {score && ran.model === model.name
            ? `Version ${score.version}, ${day(score.scoredOn)}`
            : "None for what answered"}
        </dd>
      </div>
    </dl>
  );
}

/** One agent: its evaluation, what it can use, its limits, and why each version was released. */
export function AgentAside({ agent, picked }: { agent: AgentDetails; picked: boolean }) {
  const { made } = agent;
  const box = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!picked) return undefined;
    box.current?.focus({ preventScroll: true });
    // With no room beside the team it's under it, out of sight. The app opens an address at its top
    // first, so this waits for that.
    const frame = requestAnimationFrame(() => {
      const top = box.current?.getBoundingClientRect().top ?? 0;
      if (top > window.innerHeight * 0.6) box.current?.scrollIntoView({ block: "start" });
    });
    return () => {
      cancelAnimationFrame(frame);
    };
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
            Version {agent.version}, configured for {agent.model.name}
          </p>
        </div>
      </header>
      <Evaluation agent={agent} />
      {made && (
        <>
          <Part title="Tool permissions">
            {made.tools.length ? (
              <Chips names={made.tools} />
            ) : (
              <p className="small">No tools. It only reads what it&apos;s handed.</p>
            )}
          </Part>
          <Part title="Data access">
            <Chips names={made.reads} />
          </Part>
          <Part title="Execution limits">
            <Limits limits={made.limits} />
          </Part>
          <Fold title="Skills">
            <ul className="ag-skills">
              {made.skills.map(({ name, description }) => (
                <li key={name}>
                  <b>{spoken(name)}</b>
                  <small>{description}</small>
                </li>
              ))}
            </ul>
          </Fold>
          <Fold title="System instructions">
            {made.persona === null ? (
              <p className="muted small">Only an admin can read these.</p>
            ) : (
              <div className="ag-persona">
                <Markdown text={made.persona} />
              </div>
            )}
          </Fold>
        </>
      )}
      {agent.ran && (
        <Fold title="Last run in a review">
          <LastRun ran={agent.ran} agent={agent} />
        </Fold>
      )}
      <Fold title="Version history">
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
      </Fold>
      <a className="small ag-back" href={href("agents", "scores")}>
        Compare every agent
      </a>
    </Panel>
  );
}

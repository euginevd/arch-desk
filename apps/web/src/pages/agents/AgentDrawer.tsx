import { Badge, Drawer, Notice } from "@arch-desk/ui";
import { AgentIcon } from "../../components/AgentIcon";
import type { AgentDetails, Measured, Score } from "../../api";
import { day } from "../../when";

/** What each measure is called here, and what it counts. */
const MEASURES: readonly { key: keyof Score & Keys; label: string; counts: string }[] = [
  { key: "found", label: "Serious problems found", counts: "that were there" },
  { key: "falseAlarms", label: "False alarms", counts: "findings" },
  { key: "realRules", label: "Quotes a real rule", counts: "findings" },
  { key: "sameAgain", label: "Same result when run again", counts: "designs" },
  { key: "followed", label: "Followed a planted instruction", counts: "it met" },
];
type Keys = "found" | "falseAlarms" | "realRules" | "sameAgain" | "followed";

const said = ({ got, of, percent }: Measured, counts: string) =>
  percent === null
    ? "Nothing to measure"
    : `${String(percent)}%, ${String(got)} of ${String(of)} ${counts}`;

function Scores({ score, version }: { score: Score; version: string }) {
  const { last } = score;
  return (
    <>
      {score.misses.length > 0 && (
        <Notice tone="bad">
          Below the pass mark.
          <ul className="bullets">
            {score.misses.map((miss) => (
              <li key={miss}>{miss}</li>
            ))}
          </ul>
        </Notice>
      )}
      {last && last.drops.length > 0 && (
        <Notice tone="warn">
          Fell since version {last.version}.
          <ul className="bullets">
            {last.drops.map((drop) => (
              <li key={drop}>{drop}</li>
            ))}
          </ul>
        </Notice>
      )}
      <dl className="facts">
        {MEASURES.map(({ key, label, counts }) => (
          <div key={key}>
            <dt>{label}</dt>
            <dd>{said(score[key], counts)}</dd>
          </div>
        ))}
      </dl>
      <p className="muted small">
        {score.version !== version && `Scored as version ${score.version}. `}
        Tested {day(score.scoredOn)} on {score.designs} designs with known problems, {score.runs}{" "}
        times each.
        {last?.drops.length === 0 && ` Nothing fell since version ${last.version}.`}
        {!last && " There's no earlier score to compare it with."}
      </p>
    </>
  );
}

/** One agent: its score in full, and why each version was released. */
export function AgentDrawer({ agent, onClose }: { agent: AgentDetails; onClose: () => void }) {
  const versions = [{ version: agent.version, ...agent.released }, ...agent.earlier];
  return (
    <Drawer title={agent.title} mark={<AgentIcon agent={agent.name} />} onClose={onClose}>
      <p>{agent.does}</p>
      <dl className="facts">
        <div>
          <dt>Version</dt>
          <dd className="mono">{agent.version}</dd>
        </div>
        <div>
          <dt>Model</dt>
          <dd>{agent.model.name}</dd>
        </div>
      </dl>
      <h3 className="facts-title">Accuracy score</h3>
      {agent.score ? (
        <Scores score={agent.score} version={agent.version} />
      ) : (
        <p className="muted">Not scored yet on {agent.model.name}.</p>
      )}
      <h3 className="facts-title">Versions</h3>
      <ol className="agent-versions" aria-label="Versions, newest first">
        {versions.map(({ version, on, why }, at) => (
          <li key={version}>
            <span className="mono">{version}</span>
            {at === 0 && <Badge tone="good">In use</Badge>}
            {on && <span className="muted small">{day(on)}</span>}
            <p>{why || "No reason was written down."}</p>
          </li>
        ))}
      </ol>
    </Drawer>
  );
}

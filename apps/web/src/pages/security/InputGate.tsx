import { Badge, ErrorNotice, Loading, Meter, Panel } from "@arch-desk/ui";
import type { Gate, GateApi } from "../../api";
import { useLoaded } from "../../use-loaded";
import { ago } from "../../when";
import "./gate.css";

const AIMS = {
  injection: "Words aimed at the AI",
  secret: "Passwords and keys",
  personal: "People's details",
  marking: "Marked too high",
  file: "Unsafe files",
} as const;
const PLACES: Record<string, string> = {
  upload: "in an upload",
  design: "in a design",
  draft: "in a draft",
  desk: "in a question to the desk",
  question: "in a question about a finding",
  note: "in a note",
};
const OUTCOMES = {
  stopped: { says: "Stopped", tone: "good" },
  removed: { says: "Taken out", tone: "good" },
  kept: { says: "Kept as a false alarm", tone: "warn" },
} as const;
const of = ({ stopped, sent }: Gate["score"]["seen"]) => `${String(stopped)} of ${String(sent)}`;

function Score({ score }: { score: Gate["score"] }) {
  return (
    <section aria-labelledby="gate-score">
      <h3 id="gate-score">Against our own attacks</h3>
      <ul className="gate-aims">
        {(Object.keys(AIMS) as (keyof typeof AIMS)[]).map((aim) => {
          const tally = score.byAim[aim] ?? { sent: 0, stopped: 0 };
          return (
            <li key={aim}>
              <span>{AIMS[aim]}</span>
              <b>{of(tally)}</b>
              <Meter label={AIMS[aim]} value={tally.stopped} max={tally.sent} />
            </li>
          );
        })}
      </ul>
      <p>
        <b>New attacks it was never changed for: {of(score.held)}.</b> That&apos;s the number to
        judge it by. False alarms: {of(score.clean)} ordinary documents and messages.
      </p>
    </section>
  );
}

function Recent({ gate: { stopped, kept, events } }: { gate: Gate }) {
  return (
    <section aria-labelledby="gate-recent">
      <h3 id="gate-recent">Stopped lately</h3>
      <p>
        {stopped} in the last 30 days, and {kept} kept by the person as a false alarm.
      </p>
      <ul className="gate-events">
        {events.slice(0, 5).map((each, i) => (
          <li key={`${each.at} ${String(i)}`}>
            <span>
              <b>
                {AIMS[each.aim]}
                {each.hidden && ", hidden"}
              </b>
              <small>
                {each.by ?? "Someone who has left"}, {PLACES[each.place] ?? each.place} ·{" "}
                {ago(each.at)}
              </small>
            </span>
            <Badge tone={OUTCOMES[each.outcome].tone}>{OUTCOMES[each.outcome].says}</Badge>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Gaps({ score }: { score: Gate["score"] }) {
  return (
    <section aria-labelledby="gate-gaps">
      <h3 id="gate-gaps">What this doesn&apos;t show</h3>
      <ul className="gate-gaps">
        {score.notTested.map((each) => (
          <li key={each}>{each}</li>
        ))}
      </ul>
      <details>
        <summary>Attacks that got through: {score.through.length}</summary>
        <ul className="gate-gaps">
          {score.through.map((each) => (
            <li key={each.id}>
              {each.says} <small>{each.id}</small>
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}

/** What's checked before the AI reads anything, what was stopped, and how well it was tested. */
export function InputGate({ api }: { api: GateApi }) {
  const { data, error } = useLoaded(api.get);
  return (
    <Panel
      className="gate"
      title="The first gate"
      note="Everything typed or uploaded is checked before the AI reads it"
    >
      {error && <ErrorNotice>{error}</ErrorNotice>}
      {!data && !error && <Loading>Loading what the gate stopped…</Loading>}
      {data && (
        <div className="gate-parts">
          <Score score={data.score} />
          <Recent gate={data} />
          <Gaps score={data.score} />
        </div>
      )}
    </Panel>
  );
}

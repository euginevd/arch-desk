import { Badge, ErrorNotice, Loading, Panel, Switch } from "@arch-desk/ui";
import { useState } from "react";
import type { Feature, Phase, Team } from "../../api";
import { AgentIcon } from "../../components/AgentIcon";
import type { PageProps } from "../../menu";
import { href } from "../../route";
import { useChange, useLoaded } from "../../use-loaded";
import { readinessOf } from "./readiness";
import { ResetDemo } from "./ResetDemo";
import { SwitchDialog } from "./SwitchDialog";
import "./features.css";

/** The three columns. A phase's own switch is in its panel's head, and the last two have none. */
const COLUMNS: readonly (readonly { group: Feature["group"]; title?: string }[])[] = [
  [{ group: "initiate" }, { group: "business-case" }, { group: "mobilise" }, { group: "design" }],
  [{ group: "build" }, { group: "transition" }, { group: "operate" }],
  [
    { group: "every-phase", title: "Every phase" },
    { group: "ai-and-testing", title: "AI and testing" },
  ],
];

const LOCKED = "Set in this install's settings file.";

/** "Chief reviewer" is chief-architect, the name its icon goes by. */
const slug = (name: string) =>
  name
    .toLowerCase()
    .replaceAll(" ", "-")
    .replace(/-reviewer$/, "-architect");

/** What's built and evaluated, in two labels, with the agents and the rest folded away. */
function About({ name, team }: { name: string; team: Team }) {
  const { badges, says } = readinessOf(team);
  return (
    <section className="feature-team" aria-label={`How ready ${name} is`}>
      <p>
        {badges.map(({ tone, label }) => (
          <Badge key={label} tone={tone}>
            {label}
          </Badge>
        ))}
      </p>
      <details>
        <summary>Its {team.agents.length} agents</summary>
        <ul>
          {team.agents.map((agent) => (
            <li key={agent.name}>
              <AgentIcon agent={slug(agent.name)} coming={agent.planned} />
              <span>
                {agent.name}
                <small>{agent.does}</small>
              </span>
              {agent.planned && <Badge>Planned</Badge>}
            </li>
          ))}
        </ul>
        <p>
          {says} {team.note}{" "}
          {team.evaluated.got > 0 && <a href={href("agents", "scores")}>See the evaluations</a>}
        </p>
      </details>
    </section>
  );
}

/** It works now: its own switch is on, and so is everything it needs. */
const works = (each: Feature) => each.on && !each.phaseOff && !each.waitsFor;

/** Every switch in the app, by phase of delivery. #/settings/features */
export function FeaturesSection(props: PageProps) {
  const { api, me, refresh } = props;
  const { data, error: loadError, set } = useLoaded(api.settings.features);
  const { busy, error, run } = useChange();
  const [asking, setAsking] = useState<string | null>(null);
  const features = data?.features ?? [];

  // The menu changes with it, so the person is read again too.
  const flip = (id: string, on: boolean) =>
    run(async () => {
      setAsking(null);
      set(await api.settings.switchFeature(id, !on));
      await refresh();
    });
  // One team or Requests stays on, and its phase with it. The server refuses the last one too.
  const isMain = (each: Feature) => !!each.team || each.id === "requests";
  const working = features.filter((each) => isMain(each) && works(each));
  const last = (each: Feature | undefined) =>
    !!each && !each.locked && working.length === 1 && working[0] === each;
  const teamIn = (phase: Phase) => features.find((each) => each.team && each.group === phase.id);
  const mainIn = (phase: Phase) => features.find((each) => isMain(each) && each.group === phase.id);

  const phaseToggle = (phase: Phase) => {
    const team = teamIn(phase);
    return (
      <Switch
        checked={phase.on}
        label={`${phase.name} phase`}
        disabled={busy || (phase.on && last(mainIn(phase)))}
        onClick={() => {
          // A team that goes on or off with it changes a lot, so that's asked first.
          if (team?.on && !team.locked) setAsking(phase.id);
          else void flip(phase.id, phase.on);
        }}
      />
    );
  };
  const row = (each: Feature) => (
    <li key={each.id}>
      <div className="feature">
        <span>
          <b>{each.name}</b>
          <small>{each.does}</small>
          {each.locked && <small>{LOCKED}</small>}
          {!each.on && each.cant && <small className="feature-cant">{each.cant}</small>}
          {each.waitsFor && <small>It needs {each.waitsFor}, which is off.</small>}
          {last(each) && <small>It&apos;s the last one on, so it stays on.</small>}
        </span>
        <span className="feature-switch">
          {each.locked && <Badge>Locked</Badge>}
          <Switch
            checked={works(each)}
            label={each.name}
            disabled={
              busy ||
              each.locked ||
              each.phaseOff ||
              each.waitsFor !== null ||
              last(each) ||
              (!each.on && each.cant !== null)
            }
            onClick={() => {
              if (each.team) setAsking(each.id);
              else void flip(each.id, each.on);
            }}
          />
        </span>
      </div>
      {each.team && <About name={each.name} team={each.team} />}
    </li>
  );

  const phase = data?.phases.find((each) => each.id === asking);
  const asked = phase ? teamIn(phase) : features.find((each) => each.id === asking);

  return (
    <>
      {(error ?? loadError) && <ErrorNotice>{error ?? loadError}</ErrorNotice>}
      {!data && !loadError && <Loading>Loading the features…</Loading>}
      {data && (
        <div className="features">
          {COLUMNS.map((column, i) => (
            <div key={i}>
              {column.map(({ group, title }) => {
                const phase = data.phases.find((each) => each.id === group);
                const inside = features.filter((each) => each.group === group);
                const resets = group === "ai-and-testing" && me.resets;
                // A phase with no features yet doesn't show.
                if (!inside.length && !resets) return null;
                return (
                  <Panel
                    key={group}
                    title={phase?.name ?? title ?? group}
                    actions={phase && phaseToggle(phase)}
                  >
                    {phase && !phase.on && (
                      <p className="muted small">
                        This phase is off. Each feature goes back to its own setting when it&apos;s
                        on again.
                      </p>
                    )}
                    <ul className="feature-list">
                      {inside.map(row)}
                      {resets && <ResetDemo {...props} />}
                    </ul>
                  </Panel>
                );
              })}
            </div>
          ))}
        </div>
      )}
      {asked?.team && (
        <SwitchDialog
          name={phase ? `the ${phase.name} phase` : asked.name}
          on={(phase ?? asked).on}
          phase={!!phase}
          id={asked.id}
          team={asked.team}
          busy={busy}
          onSwitch={() => void flip((phase ?? asked).id, (phase ?? asked).on)}
          onClose={() => {
            setAsking(null);
          }}
        />
      )}
    </>
  );
}

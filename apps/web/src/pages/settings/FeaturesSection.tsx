import { Badge, ErrorNotice, Loading, Panel, Switch } from "@arch-desk/ui";
import { useState } from "react";
import type { Feature, Team } from "../../api";
import { AgentIcon } from "../../components/AgentIcon";
import type { PageProps } from "../../menu";
import { href } from "../../route";
import { useChange, useLoaded } from "../../use-loaded";
import { readinessOf } from "./readiness";
import { ResetDemo } from "./ResetDemo";
import { SwitchDialog } from "./SwitchDialog";
import "./features.css";

/** The three columns. A team's own switch is in its panel's head. */
const COLUMNS: readonly (readonly { group: Feature["group"]; title?: string }[])[] = [
  [{ group: "architecture" }],
  [{ group: "assurance" }, { group: "portfolio" }],
  [
    { group: "shared", title: "Across the app" },
    { group: "ai", title: "AI operations" },
    { group: "testing", title: "Testing and demos" },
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

/** Every switch in the app, in one place. #/settings/features */
export function FeaturesSection(props: PageProps) {
  const { api, me, refresh } = props;
  const { data: features, error: loadError, set } = useLoaded(api.settings.features);
  const { busy, error, run } = useChange();
  const [asking, setAsking] = useState<string | null>(null);
  const asked = features?.find((each) => each.id === asking);

  // The menu changes with it, so the person is read again too.
  const flip = ({ id, on }: Feature) =>
    run(async () => {
      setAsking(null);
      set(await api.settings.switchFeature(id, !on));
      await refresh();
    });
  // The last team on stays on. The server refuses it too.
  const last = ({ team, on }: Feature) =>
    team !== null && on && features?.filter((each) => each.team && each.on).length === 1;

  const toggle = (each: Feature) => (
    <span className="feature-switch">
      {each.locked && <Badge>Locked</Badge>}
      <Switch
        checked={each.on && !each.waitsFor}
        label={each.name}
        disabled={
          busy || each.locked || !!each.waitsFor || last(each) || (!each.on && each.cant !== null)
        }
        onClick={() => {
          // A team going on or off changes a lot, so that's asked first.
          if (each.team) setAsking(each.id);
          else void flip(each);
        }}
      />
    </span>
  );
  const row = (each: Feature) => (
    <li key={each.id} className="feature">
      <span>
        <b>{each.name}</b>
        <small>{each.does}</small>
        {each.locked && <small>{LOCKED}</small>}
        {each.waitsFor && <small>Needs {each.waitsFor}, which is off.</small>}
        {!each.on && each.cant && <small className="feature-cant">{each.cant}</small>}
      </span>
      {toggle(each)}
    </li>
  );

  return (
    <>
      {(error ?? loadError) && <ErrorNotice>{error ?? loadError}</ErrorNotice>}
      {!features && !loadError && <Loading>Loading the features…</Loading>}
      {features && (
        <div className="features">
          {COLUMNS.map((column, i) => (
            <div key={i}>
              {column.map(({ group, title }) => {
                const inside = features.filter((each) => each.group === group);
                const lead = inside.find((each) => each.team);
                const rest = inside.filter((each) => each !== lead);
                const resets = group === "testing" && me.resets;
                if (!inside.length && !resets) return null;
                return (
                  <Panel
                    key={group}
                    title={lead?.name ?? title ?? group}
                    actions={lead && toggle(lead)}
                  >
                    {lead?.team && (
                      <>
                        <p className="muted small">
                          {lead.does}
                          {last(lead) && " One team always stays on."}
                          {lead.locked && ` ${LOCKED}`}
                        </p>
                        <About name={lead.name} team={lead.team} />
                      </>
                    )}
                    {(rest.length > 0 || resets) && (
                      <ul className="feature-list">
                        {rest.map(row)}
                        {resets && <ResetDemo {...props} />}
                      </ul>
                    )}
                  </Panel>
                );
              })}
            </div>
          ))}
        </div>
      )}
      {asked?.team && (
        <SwitchDialog
          feature={asked}
          team={asked.team}
          busy={busy}
          onSwitch={() => void flip(asked)}
          onClose={() => {
            setAsking(null);
          }}
        />
      )}
    </>
  );
}

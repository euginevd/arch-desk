import { Badge, ErrorNotice, Loading, Panel, Switch } from "@arch-desk/ui";
import { useState } from "react";
import type { Team } from "../../api";
import { AgentIcon } from "../../components/AgentIcon";
import type { PageProps } from "../../menu";
import { href } from "../../route";
import { useChange, useLoaded } from "../../use-loaded";
import { readinessOf } from "./readiness";
import { SwitchDialog } from "./SwitchDialog";

/** "Chief reviewer" is chief-architect, the name its icon goes by. */
const slug = (name: string) =>
  name
    .toLowerCase()
    .replaceAll(" ", "-")
    .replace(/-reviewer$/, "-architect");

/** What's built and evaluated, in two labels, with the rest folded away. */
function Readiness({ team }: { team: Team }) {
  const { badges, says } = readinessOf(team);
  return (
    <section className="team-ready" aria-label={`How ready ${team.name} is`}>
      <h3>Readiness</h3>
      <p>
        {badges.map(({ tone, label }) => (
          <Badge key={label} tone={tone}>
            {label}
          </Badge>
        ))}
      </p>
      <details>
        <summary>Details</summary>
        <p>{says}</p>
        {team.note && <p>{team.note}</p>}
        {team.evaluated.got > 0 && (
          <p>
            <a href={href("agents", "scores")}>See the evaluations</a>
          </p>
        )}
      </details>
    </section>
  );
}

export function TeamsSection({ api, refresh }: PageProps) {
  const { data: teams, error: loadError, set } = useLoaded(api.settings.teams);
  const { busy, error, run } = useChange();
  const [asking, setAsking] = useState<string | null>(null);
  const asked = teams?.find((team) => team.id === asking);

  // The menu can change with it, so the person is read again too.
  const flip = (team: Team) =>
    run(async () => {
      setAsking(null);
      set(await api.settings.switchTeam(team.id, !team.on));
      await refresh();
    });
  // The last one on stays on. The server refuses it too.
  const last = (team: Team) => team.on && (teams ?? []).filter((each) => each.on).length === 1;

  return (
    <>
      {(error ?? loadError) && <ErrorNotice>{error ?? loadError}</ErrorNotice>}
      {!teams && !loadError && <Loading>Loading the teams…</Loading>}
      <div className="team-cards">
        {teams?.map((team) => (
          <Panel
            key={team.id}
            title={team.name}
            actions={
              <span className="team-on">
                <Badge tone={team.on ? "good" : "neutral"}>
                  {team.on ? "Enabled" : "Disabled"}
                </Badge>
                <Switch
                  checked={team.on}
                  label={team.name}
                  disabled={busy || last(team)}
                  onClick={() => {
                    setAsking(team.id);
                  }}
                />
              </span>
            }
          >
            <p className="muted small">{team.does}</p>
            <ul className="rows">
              {team.agents.map((agent) => (
                <li key={agent.name} className="agent-row">
                  <AgentIcon agent={slug(agent.name)} coming={!team.on || agent.planned} />
                  <span>
                    {agent.name}
                    <small>{agent.does}</small>
                  </span>
                  {agent.planned && <Badge>Planned</Badge>}
                </li>
              ))}
            </ul>
            {last(team) && (
              <p className="muted small team-last">
                One product always stays on. Enable another to disable this one.
              </p>
            )}
            <Readiness team={team} />
          </Panel>
        ))}
      </div>
      {asked && (
        <SwitchDialog
          team={asked}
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

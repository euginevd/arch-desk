import { Badge, ErrorNotice, Loading, Panel, Switch } from "@arch-desk/ui";
import type { Team } from "../../api";
import { AgentIcon } from "../../components/AgentIcon";
import type { PageProps } from "../../menu";
import { useChange, useLoaded } from "../../use-loaded";

/** "Chief architect" is chief-architect, the name its icon goes by. */
const slug = (name: string) => name.toLowerCase().replaceAll(" ", "-");

export function TeamsSection({ api, refresh }: PageProps) {
  const { data: teams, error: loadError, set } = useLoaded(api.settings.teams);
  const { busy, error, run } = useChange();

  // The menu can change with it, so the person is read again too.
  const flip = (team: Team) =>
    run(async () => {
      set(await api.settings.switchTeam(team.id, !team.on));
      await refresh();
    });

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
              team.always ? (
                <Badge tone="good">Always on</Badge>
              ) : (
                <Switch
                  checked={team.on}
                  label={team.name}
                  disabled={busy}
                  onClick={() => void flip(team)}
                />
              )
            }
          >
            <p className="muted small">{team.does}</p>
            <ul className="rows">
              {team.agents.map((agent) => (
                <li key={agent.name} className="agent-row">
                  <AgentIcon agent={slug(agent.name)} coming={!team.on} />
                  <span>
                    {agent.name}
                    <small>{agent.does}</small>
                  </span>
                </li>
              ))}
            </ul>
            {team.note && <p className="muted small team-note">{team.note}</p>}
          </Panel>
        ))}
      </div>
    </>
  );
}

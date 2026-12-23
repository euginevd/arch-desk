import { EmptyState, ErrorNotice, Loading, PageHeader } from "@arch-desk/ui";
import type { PageProps } from "../menu";
import { go } from "../route";
import { useLoaded } from "../use-loaded";
import { AgentDrawer } from "./agents/AgentDrawer";
import { TeamPanel } from "./agents/TeamPanel";
import "./facts.css";
import "./agents/agents.css";

/** Each agent's version and how accurate it is. #/agents/<name> opens one. */
export function AgentsPage({ api, me, path }: PageProps) {
  const { data: teams, error } = useLoaded(api.agents.teams);
  const wanted = path[0];
  const open = teams?.flatMap((team) => team.agents).find((agent) => agent.name === wanted);

  return (
    <>
      <PageHeader
        title="Agents"
        line="Each agent's version and accuracy score, tested on known problems."
      />
      {error && <ErrorNotice>{error}</ErrorNotice>}
      {!teams && !error && <Loading>Loading the agents…</Loading>}
      {teams?.length === 0 && <EmptyState title="No agents here yet." />}
      {teams && wanted && !open && (
        <ErrorNotice>There&apos;s no agent called {wanted} here.</ErrorNotice>
      )}
      <div className="agent-teams">
        {teams?.map((team) => (
          <TeamPanel key={team.id} team={team} canSwitch={me.can.includes("teams.manage")} />
        ))}
      </div>
      {open && (
        <AgentDrawer
          key={open.name}
          agent={open}
          onClose={() => {
            go("agents");
          }}
        />
      )}
    </>
  );
}

import { ErrorNotice, Loading, PageHeader, TabPanel, Tabs } from "@arch-desk/ui";
import type { PageProps } from "../menu";
import { go } from "../route";
import { useLoaded } from "../use-loaded";
import { CostTab } from "./agents/CostTab";
import { ScoresTab } from "./agents/ScoresTab";
import { TeamMap } from "./agents/TeamMap";
import { VersionsTab } from "./agents/VersionsTab";
import { builtTeams } from "./agents/words";
import "./agents/agents.css";

const TABS = [
  { id: "team", label: "Team" },
  { id: "scores", label: "Scores" },
  { id: "versions", label: "Versions" },
  { id: "cost", label: "Cost" },
] as const;

/** The agents: how they work together, their scores, versions and cost. #/agents/<name> opens one. */
export function AgentsPage({ api, me, path }: PageProps) {
  const { data: teams, error } = useLoaded(api.agents.teams);
  // What it costs is the administrator's to see.
  const tabs = TABS.filter(({ id }) => id !== "cost" || me.can.includes("models.budget"));
  const tab = tabs.find(({ id }) => id === path[0]) ?? TABS[0];
  const agents = teams && builtTeams(teams).flatMap((team) => team.agents);
  // The first one is open until someone picks another.
  const wanted = tab.id === "team" ? path.find((part) => part !== "team") : undefined;
  const open = wanted ? agents?.find((agent) => agent.name === wanted) : agents?.[0];

  return (
    <>
      <PageHeader title="Agents" line="Who does what, how well, and what it costs." />
      <Tabs
        label="Agents"
        tabs={tabs}
        current={tab.id}
        onChange={(id) => {
          go(...(id === "team" ? ["agents"] : ["agents", id]));
        }}
      />
      {error && <ErrorNotice>{error}</ErrorNotice>}
      {!agents && !error && <Loading>Loading the agents…</Loading>}
      {agents && (
        <div>
          <TabPanel id={tab.id}>
            {tab.id === "team" && !open && (
              <ErrorNotice>There&apos;s no agent called {wanted} here.</ErrorNotice>
            )}
            {tab.id === "team" && <TeamMap agents={agents} open={open} picked={Boolean(wanted)} />}
            {tab.id === "scores" && <ScoresTab agents={agents} />}
            {tab.id === "versions" && <VersionsTab agents={agents} />}
            {tab.id === "cost" && <CostTab agents={agents} load={api.models.budget} />}
          </TabPanel>
        </div>
      )}
    </>
  );
}

import { ErrorNotice, Loading, PageHeader } from "@arch-desk/ui";
import type { PageProps } from "../menu";
import { useLoaded } from "../use-loaded";
import { CostTab } from "./agents/CostTab";
import { ScoresTab } from "./agents/ScoresTab";
import { TeamMap } from "./agents/TeamMap";
import { VersionsTab } from "./agents/VersionsTab";
import { builtTeams } from "./agents/words";
import "./agents/agents.css";

const VIEWS = [
  { id: "team", label: "Agents", line: "Who does what in a review, and what each agent can use." },
  {
    id: "scores",
    label: "Evaluations",
    line: "How each agent did on designs with known problems.",
  },
  { id: "versions", label: "Versions", line: "What each agent is on now, and what changed." },
  { id: "cost", label: "Cost", line: "What each agent spent on the AI model." },
] as const;

/** The agents, and a page each for their evaluations, versions and cost. #/agents/<name> opens one. */
export function AgentsPage({ api, me, path }: PageProps) {
  const { data: teams, error } = useLoaded(api.agents.teams);
  // What it costs is the administrator's to see.
  const views = VIEWS.filter(({ id }) => id !== "cost" || me.can.includes("models.budget"));
  const view = views.find(({ id }) => id === path[0]) ?? VIEWS[0];
  const agents = teams && builtTeams(teams).flatMap((team) => team.agents);
  // The first one is open until someone picks another.
  const wanted = view.id === "team" ? path.find((part) => part !== "team") : undefined;
  const open = wanted ? agents?.find((agent) => agent.name === wanted) : agents?.[0];

  return (
    <>
      <PageHeader title={view.label} line={view.line} />
      {error && <ErrorNotice>{error}</ErrorNotice>}
      {!agents && !error && <Loading>Loading the agents…</Loading>}
      {agents && (
        <>
          {view.id === "team" && !open && (
            <ErrorNotice>There&apos;s no agent called {wanted} here.</ErrorNotice>
          )}
          {view.id === "team" && <TeamMap agents={agents} open={open} picked={Boolean(wanted)} />}
          {view.id === "scores" && <ScoresTab agents={agents} />}
          {view.id === "versions" && <VersionsTab agents={agents} />}
          {view.id === "cost" && <CostTab agents={agents} load={api.models.budget} />}
        </>
      )}
    </>
  );
}

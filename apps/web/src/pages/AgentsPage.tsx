import { ErrorNotice, Loading, PageHeader } from "@arch-desk/ui";
import type { PageProps } from "../menu";
import { useLoaded } from "../use-loaded";
import { CostTab } from "./agents/CostTab";
import { ModelsTab } from "./agents/ModelsTab";
import { ScoresTab } from "./agents/ScoresTab";
import { TeamMap } from "./agents/TeamMap";
import { builtTeams } from "./agents/words";
import "./agents/agents.css";

const VIEWS = [
  {
    id: "team",
    label: "Agents",
    line: "Who does what in a review, what each agent can use, and what changed in each version.",
  },
  {
    id: "scores",
    label: "Evaluations",
    line: "How each agent did on designs with known problems, and what reviewers say on real ones.",
  },
  {
    id: "models",
    label: "Model choice",
    line: "Which AI model suits each agent, and the test results that decide it.",
  },
  { id: "cost", label: "Cost", line: "What each agent spent on the AI model." },
] as const;
/** Both open the picture of the team. The versions had a page of their own once. */
const MAP = ["team", "versions"];

/** The agents with their versions, and a page each for their evaluations and cost. #/agents/<name> opens one. */
export function AgentsPage({ api, me, path }: PageProps) {
  const { data: teams, error } = useLoaded(api.agents.teams);
  // What it costs is the operator's to see.
  const views = VIEWS.filter(
    ({ id }) =>
      (id !== "cost" || me.can.includes("models.budget")) &&
      (id !== "models" || me.features.includes("model-choice")),
  );
  const view = views.find(({ id }) => id === path[0]) ?? VIEWS[0];
  const agents = teams && builtTeams(teams).flatMap((team) => team.agents);
  // The first one is open until someone picks another.
  const wanted = view.id === "team" ? path.find((part) => !MAP.includes(part)) : undefined;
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
          {view.id === "models" && <ModelsTab load={api.agents.comparison} />}
          {view.id === "cost" && <CostTab agents={agents} load={api.models.budget} />}
        </>
      )}
    </>
  );
}

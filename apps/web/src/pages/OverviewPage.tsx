import { ErrorNotice, Loading, PageHeader, Skeleton } from "@arch-desk/ui";
import { greeting } from "../greeting";
import type { PageProps } from "../menu";
import { useLoaded } from "../use-loaded";
import { usePoll } from "../use-poll";
import { builtTeams } from "./agents/words";
import { hasStarted, NextSteps } from "./home/NextSteps";
import { Running } from "./home/Running";
import { TeamAtWork } from "./home/TeamAtWork";

/** Often enough to see an agent at work. */
const CHECKED_MS = 15_000;

/** The Admin portal's first page: the agents, and how arch-desk is running. It shows no designs. */
export function OverviewPage({ api, me }: PageProps) {
  const { data: home, error, reload } = useLoaded(api.home.get);
  const { data: teams } = useLoaded(api.agents.teams);
  const facts = home?.administrator;
  usePoll(reload, Boolean(facts), CHECKED_MS);
  return (
    <>
      <PageHeader {...greeting(me.name)} />
      {error ? (
        <ErrorNotice>{error}</ErrorNotice>
      ) : facts ? (
        <>
          {facts.inUse && !hasStarted(facts) && <NextSteps me={me} facts={facts} />}
          <Running facts={facts} onHandled={(alert) => api.home.handled(alert).then(reload)}>
            <TeamAtWork
              agents={teams && builtTeams(teams).flatMap((team) => team.agents)}
              facts={facts}
            />
          </Running>
        </>
      ) : (
        <>
          <Loading>Checking how it's running…</Loading>
          <Skeleton rows={4} />
        </>
      )}
    </>
  );
}

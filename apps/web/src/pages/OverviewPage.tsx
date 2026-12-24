import { ErrorNotice, Loading, PageHeader, Skeleton } from "@arch-desk/ui";
import { reach } from "../admin";
import { greeting } from "../greeting";
import type { PageProps } from "../menu";
import { useLoaded } from "../use-loaded";
import { usePoll } from "../use-poll";
import { builtTeams } from "./agents/words";
import { Running } from "./home/Running";
import { TeamAtWork } from "./home/TeamAtWork";

/** Often enough to see an agent at work. */
const CHECKED_MS = 15_000;

/** For an admin, who can't open the agents. */
const noTeams = () => Promise.resolve(null);

/** The Admin portal's first page: the agents, and how arch-desk is running. It shows no designs. */
export function OverviewPage({ api, me }: PageProps) {
  const { data: home, error, reload } = useLoaded(api.home.get);
  const { data: teams } = useLoaded(me.can.includes("agents.read") ? api.agents.teams : noTeams);
  /** An admin and an operator share this page, and each can open only their own from it. */
  const open = (to: string) => reach(me, to);
  const facts = home?.administrator;
  usePoll(reload, Boolean(facts), CHECKED_MS);
  return (
    <>
      <PageHeader {...greeting(me.name)} />
      {error ? (
        <ErrorNotice>{error}</ErrorNotice>
      ) : facts ? (
        <>
          <Running
            facts={facts}
            reach={open}
            onHandled={(alert) => api.home.handled(alert).then(reload)}
          >
            <TeamAtWork
              agents={teams && builtTeams(teams).flatMap((team) => team.agents)}
              facts={facts}
              reach={open}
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

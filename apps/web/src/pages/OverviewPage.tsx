import { ErrorNotice, Loading, PageHeader, Skeleton } from "@arch-desk/ui";
import { greeting } from "../greeting";
import type { PageProps } from "../menu";
import { useLoaded } from "../use-loaded";
import { usePoll } from "../use-poll";
import { builtTeams } from "./agents/words";
import { hasStarted, SetUp } from "./home/SetUp";
import { Running } from "./home/Running";
import { TeamAtWork } from "./home/TeamAtWork";

/** Often enough to see an agent at work. */
const CHECKED_MS = 15_000;

/** The Admin portal's first page: the agents, and how arch-desk is running. It shows no designs. */
export function OverviewPage({ api, me, refresh }: PageProps) {
  const { data: home, error, reload } = useLoaded(api.home.get);
  const { data: teams } = useLoaded(api.agents.teams);
  const facts = home?.administrator;
  /** The first day: nothing has come in, and this person can set it up. */
  const first = facts && me.can.includes("rules.connect") && (!facts.inUse || !hasStarted(facts));
  /** With no standards there's nothing to report on. */
  const empty = first && !facts.inUse && !hasStarted(facts);
  usePoll(reload, Boolean(facts), CHECKED_MS);
  return (
    <>
      <PageHeader {...greeting(me.name)} />
      {error ? (
        <ErrorNotice>{error}</ErrorNotice>
      ) : facts ? (
        <>
          {first && (
            <SetUp
              api={api}
              me={me}
              facts={facts}
              // Publishing opens the other portals too, for someone who works in both.
              onChanged={() => Promise.all([reload(), refresh()])}
            />
          )}
          {!empty && (
            <Running facts={facts} onHandled={(alert) => api.home.handled(alert).then(reload)}>
              <TeamAtWork
                agents={teams && builtTeams(teams).flatMap((team) => team.agents)}
                facts={facts}
              />
            </Running>
          )}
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

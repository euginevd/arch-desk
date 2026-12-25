import { ErrorNotice, Loading, PageHeader, Skeleton } from "@arch-desk/ui";
import { reach } from "../admin";
import { greeting } from "../greeting";
import type { PageProps } from "../menu";
import { useLoaded } from "../use-loaded";
import { usePoll } from "../use-poll";
import { builtTeams } from "./agents/words";
import { Operator } from "./home/Operator";

/** Often enough to see an agent at work. */
const CHECKED_MS = 15_000;

/** The Admin portal's first page: how arch-desk is running, with the agents for whoever runs them. It shows no designs. */
export function OverviewPage({ api, me }: PageProps) {
  const { data: home, error, reload } = useLoaded(api.home.get);
  const { data: teams } = useLoaded(api.agents.teams);
  const { data: safe, error: unsafe } = useLoaded(api.settings.security);
  const { data: gate, error: noGate } = useLoaded(api.gate.get);
  const open = (to: string) => reach(me, to);
  const facts = home?.administrator;
  const handled = (alert: string) => api.home.handled(alert).then(reload);
  usePoll(reload, Boolean(facts), CHECKED_MS);
  return (
    <>
      {!(facts && !error) && (
        <div className="ink-panel">
          <PageHeader {...greeting(me.name)} />
        </div>
      )}
      {error ? (
        <ErrorNotice>{error}</ErrorNotice>
      ) : facts ? (
        <Operator
          header={<PageHeader {...greeting(me.name)} />}
          facts={facts}
          agents={teams && builtTeams(teams).flatMap((team) => team.agents)}
          safe={safe}
          gate={gate}
          error={unsafe ?? noGate}
          reach={open}
          onHandled={handled}
        />
      ) : (
        <>
          <Loading>Checking how it's running…</Loading>
          <Skeleton rows={4} />
        </>
      )}
    </>
  );
}

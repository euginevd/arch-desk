import { ErrorNotice, Loading, PageHeader, Skeleton } from "@arch-desk/ui";
import { reach } from "../admin";
import { greeting } from "../greeting";
import type { PageProps } from "../menu";
import { useLoaded } from "../use-loaded";
import { usePoll } from "../use-poll";
import { builtTeams } from "./agents/words";
import { PlatformAdmin } from "./home/PlatformAdmin";
import { Operator } from "./home/Operator";

/** Often enough to see an agent at work. */
const CHECKED_MS = 15_000;

/** For an admin, who can't open the agents or their protections. */
const nothing = () => Promise.resolve(null);

/** The Admin portal's first page: how arch-desk is running, with the agents for whoever runs them. It shows no designs. */
export function OverviewPage({ api, me }: PageProps) {
  const { data: home, error, reload } = useLoaded(api.home.get);
  const runsAi = me.can.includes("guardrails.manage");
  const { data: teams } = useLoaded(runsAi ? api.agents.teams : nothing);
  const { data: safe, error: unsafe } = useLoaded(runsAi ? api.settings.security : nothing);
  const { data: gate, error: noGate } = useLoaded(runsAi ? api.gate.get : nothing);
  /** An admin and an operator share this page, and each can open only their own from it. */
  const open = (to: string) => reach(me, to);
  const facts = home?.administrator;
  const handled = (alert: string) => api.home.handled(alert).then(reload);
  usePoll(reload, Boolean(facts), CHECKED_MS);
  return (
    <>
      <PageHeader {...greeting(me.name)} />
      {error ? (
        <ErrorNotice>{error}</ErrorNotice>
      ) : facts ? (
        runsAi ? (
          <Operator
            facts={facts}
            agents={teams && builtTeams(teams).flatMap((team) => team.agents)}
            safe={safe}
            gate={gate}
            error={unsafe ?? noGate}
            reach={open}
            admin={me.can.includes("people.manage")}
            onHandled={handled}
          />
        ) : (
          <PlatformAdmin facts={facts} reach={open} onHandled={handled} />
        )
      ) : (
        <>
          <Loading>Checking how it's running…</Loading>
          <Skeleton rows={4} />
        </>
      )}
    </>
  );
}

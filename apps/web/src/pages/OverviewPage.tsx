import { ErrorNotice, Loading, PageHeader, Skeleton } from "@arch-desk/ui";
import type { Home } from "../api";
import { greeting } from "../greeting";
import type { PageProps } from "../menu";
import { useLoaded } from "../use-loaded";
import { usePoll } from "../use-poll";
import { builtTeams } from "./agents/words";
import { Running } from "./home/Running";
import { TeamAtWork } from "./home/TeamAtWork";
import { usd } from "./settings/money";

/** Often enough to see an agent at work. */
const CHECKED_MS = 15_000;

/** The last few days in one slim strip. */
function Week({ week }: Pick<NonNullable<Home["administrator"]>, "week">) {
  return (
    <section className="ov-week" aria-label={`Last ${String(week.days)} days`}>
      <h2>Last {week.days} days</h2>
      <dl>
        <div>
          <dt>Designs submitted</dt>
          <dd>{week.sentIn}</dd>
        </div>
        <div>
          <dt>Signed</dt>
          <dd>{week.signed}</dd>
        </div>
        <div>
          <dt>Spent</dt>
          <dd>{usd(week.spentUsd)}</dd>
        </div>
      </dl>
    </section>
  );
}

/** The Admin portal's first page: the agents, and how arch-desk is running. It shows no designs. */
export function OverviewPage({ api, me }: PageProps) {
  const { data: home, error, reload } = useLoaded(api.home.get);
  const { data: teams } = useLoaded(api.agents.teams);
  const facts = home?.administrator;
  usePoll(reload, Boolean(facts), CHECKED_MS);
  return (
    <>
      <PageHeader {...greeting(me.name)} actions={facts && <Week week={facts.week} />} />
      {error ? (
        <ErrorNotice>{error}</ErrorNotice>
      ) : facts ? (
        <Running facts={facts} onHandled={(alert) => api.home.handled(alert).then(reload)}>
          <TeamAtWork
            agents={teams && builtTeams(teams).flatMap((team) => team.agents)}
            facts={facts}
          />
        </Running>
      ) : (
        <>
          <Loading>Checking how it's running…</Loading>
          <Skeleton rows={4} />
        </>
      )}
    </>
  );
}

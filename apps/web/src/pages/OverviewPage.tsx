import { ErrorNotice, Loading, PageHeader, Skeleton } from "@arch-desk/ui";
import { greeting } from "../greeting";
import type { PageProps } from "../menu";
import { useLoaded } from "../use-loaded";
import { usePoll } from "../use-poll";
import { Running } from "./home/Running";
import "./HomePage.css";

/** How often the server checks for alerts. Nothing here changes faster. */
const CHECKED_MS = 60_000;

/** The Admin portal's first page: how arch-desk is running. It shows no designs. */
export function OverviewPage({ api, me }: PageProps) {
  const { data: home, error, reload } = useLoaded(api.home.get);
  usePoll(reload, Boolean(home?.administrator), CHECKED_MS);
  return (
    <>
      <PageHeader {...greeting(me.name)} line={`How arch-desk is running for ${me.workspace}.`} />
      {error ? (
        <ErrorNotice>{error}</ErrorNotice>
      ) : home?.administrator ? (
        <Running
          facts={home.administrator}
          onHandled={(alert) => api.home.handled(alert).then(reload)}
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

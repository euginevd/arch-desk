import { ErrorNotice, Loading, PageHeader, Skeleton } from "@arch-desk/ui";
import { designRow, WorkRows } from "../components/WorkRows";
import type { PageProps } from "../menu";
import { useLoaded } from "../use-loaded";
import { DesignPage } from "./DesignPage";

/** What this person's teams have sent in. #/requests/<id> is one of them, from start to finish. */
export function RequestsPage(props: PageProps) {
  return props.path.length ? <DesignPage key={props.path[0]} {...props} /> : <All {...props} />;
}

function All({ api }: PageProps) {
  const { data: designs, error } = useLoaded(api.designs.list);
  return (
    <>
      <PageHeader title="Your requests" />
      {error ? (
        <ErrorNotice>{error}</ErrorNotice>
      ) : designs ? (
        <WorkRows
          label="Your requests"
          rows={designs.map((each) => designRow(each, false, "requests"))}
        />
      ) : (
        <>
          <Loading>Loading your requests…</Loading>
          <Skeleton rows={4} />
        </>
      )}
    </>
  );
}

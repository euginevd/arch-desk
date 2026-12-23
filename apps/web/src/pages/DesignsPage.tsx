import { EmptyState, PageHeader } from "@arch-desk/ui";
import type { PageProps } from "../menu";
import { DesignPage } from "./DesignPage";

/** Every design, by stage. #/designs/<id> is one design's review page. */
export function DesignsPage(props: PageProps) {
  if (props.path[0]) return <DesignPage {...props} />;
  return (
    <>
      <PageHeader title="Designs" line="Every design being worked on, from intake to signature." />
      <EmptyState title="No designs yet.">
        Each design shows here with who's working on it and what it's waiting for.
      </EmptyState>
    </>
  );
}

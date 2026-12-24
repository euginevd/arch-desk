import { PageHeader } from "@arch-desk/ui";
import type { PageProps } from "../menu";
import { href } from "../route";
import { RulesConnection } from "./rules/Connection";

/** Where standards come from. */
export function ConnectionsPage(props: PageProps) {
  return (
    <>
      <PageHeader
        title="Connections"
        line={
          <>
            Your <a href={href("standards")}>standards</a> come from your GitHub repo, or from files
            you upload. arch-desk keeps its own copy of each version.
          </>
        }
      />
      <RulesConnection {...props} />
    </>
  );
}

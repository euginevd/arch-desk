import { PageHeader } from "@arch-desk/ui";
import type { PageProps } from "../menu";
import { href } from "../route";
import { RulesConnection } from "./rules/Connection";

/** Where standards come from. GitHub is the one source there is. */
export function ConnectionsPage(props: PageProps) {
  return (
    <>
      <PageHeader
        title="Connections"
        line={
          <>
            Your <a href={href("standards")}>standards</a> come from a GitHub repo. arch-desk keeps
            a read-only copy, marked with the commit it came from.
          </>
        }
      />
      <RulesConnection {...props} />
    </>
  );
}

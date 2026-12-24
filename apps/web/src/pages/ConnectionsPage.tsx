import { PageHeader } from "@arch-desk/ui";
import type { PageProps } from "../menu";
import { href } from "../route";
import { RulesConnection } from "./rules/Connection";

/** What arch-desk is hooked up to. */
export function ConnectionsPage(props: PageProps) {
  return (
    <>
      <PageHeader
        title="Connections"
        line={
          <>
            What arch-desk is hooked up to. Each version it loads is in{" "}
            <a href={href("standards")}>Standards</a>.
          </>
        }
      />
      <RulesConnection {...props} />
    </>
  );
}

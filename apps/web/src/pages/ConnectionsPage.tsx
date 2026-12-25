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
            What arch-desk is hooked up to.{" "}
            {props.me.can.includes("rules.publish") ? (
              <>
                Each version it loads is in <a href={href("standards")}>Rules</a>.
              </>
            ) : (
              "A lead reviewer publishes each version of the rules it loads."
            )}
          </>
        }
      />
      <RulesConnection {...props} />
    </>
  );
}

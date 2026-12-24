import { Badge, ButtonLink, ErrorNotice, PageHeader, Toast } from "@arch-desk/ui";
import { Download } from "lucide-react";
import { useState } from "react";
import { exportUrl, type RegisterFilter } from "../api";
import type { PageProps } from "../menu";
import { go } from "../route";
import { useLoaded } from "../use-loaded";
import { Conditions } from "./decisions/Conditions";
import { DecisionDrawer } from "./decisions/DecisionDrawer";
import { ExceptionDrawer } from "./decisions/ExceptionDrawer";
import { Exceptions } from "./decisions/Exceptions";
import { Register } from "./decisions/Register";
import "./DecisionsPage.css";

/**
 * What was decided, and for an architect what's still owed on it. Whoever oversees them has that on
 * Governance's Overview. #/decisions/<id> opens one record's trail over it.
 */
export function DecisionsPage({ api: { decisions: api }, me, path }: PageProps) {
  const can = (action: string) => me.can.includes(action);
  // A chief architect, and risk and audit: they check on decisions, and have no say in one.
  const oversees = !can("decisions.recommend");
  const [filter, setFilter] = useState<RegisterFilter>({});
  /** Goes up when a record may have changed, so the register is read again. */
  const [version, setVersion] = useState(0);
  const [says, setSays] = useState<string | null>(null);

  const exceptions = useLoaded(api.exceptions);
  const conditions = useLoaded(api.conditions);

  const refresh = () => {
    setVersion((now) => now + 1);
    for (const each of [exceptions, conditions]) each.reload().catch(() => undefined);
  };
  // #/decisions/conditions is this page, at the dates to follow up.
  const id = path[0] === "conditions" ? undefined : path[0];
  const open = exceptions.data?.find((each) => each.id === id);
  // An exception opens at its own address here too, once the list says it's one.
  const recordId =
    open || (id?.startsWith("E-") && !exceptions.data && !exceptions.error) ? undefined : id;

  return (
    <>
      <PageHeader
        title={oversees ? "Decision log" : "Decisions"}
        eyebrow={oversees && <Badge>Oversight view</Badge>}
        line={
          oversees
            ? "Every signed decision, and who signed it."
            : "What was decided, by whom, and what still has to happen."
        }
        actions={
          <ButtonLink
            variant="secondary"
            href={exportUrl(filter)}
            download
            title="The signed decisions shown here, as a CSV file. Drafts are left out."
          >
            <Download size={16} strokeWidth={1.75} aria-hidden="true" />
            Export
          </ButtonLink>
        }
      />
      {!oversees && conditions.error && <ErrorNotice>Conditions: {conditions.error}</ErrorNotice>}
      {!oversees && conditions.data && (
        <Conditions
          api={api}
          list={conditions.data}
          closes={can("conditions.close")}
          onDone={(words) => {
            setSays(words);
            refresh();
          }}
        />
      )}
      {exceptions.error && <ErrorNotice>Exceptions: {exceptions.error}</ErrorNotice>}
      {!oversees && exceptions.data && (
        <Exceptions list={exceptions.data} opensRules={can("rules.read")} />
      )}

      <Register api={api} filter={filter} onFilter={setFilter} me={me} version={version} />

      {recordId !== undefined && (
        <DecisionDrawer
          key={recordId}
          api={api}
          id={recordId}
          opensDesigns={can("designs.read")}
          opensRules={can("rules.read")}
          onClose={() => {
            go("decisions");
          }}
        />
      )}
      {open && (
        <ExceptionDrawer
          api={api}
          exception={open}
          can={{
            ask: can("exceptions.ask-fix"),
            extend: can("findings.accept"),
            close: can("exceptions.close"),
            readRules: can("rules.read"),
          }}
          onClose={() => {
            go("decisions");
          }}
          onChanged={(what, stay) => {
            if (!stay) go("decisions");
            setSays(what);
            refresh();
          }}
        />
      )}
      <Toast
        message={says}
        onClose={() => {
          setSays(null);
        }}
      />
    </>
  );
}

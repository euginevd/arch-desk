import { ButtonLink, ErrorNotice, PageHeader, Toast } from "@arch-desk/ui";
import { Download } from "lucide-react";
import { useState } from "react";
import { exportUrl, type RegisterFilter } from "../api";
import type { PageProps } from "../menu";
import { go } from "../route";
import { useLoaded } from "../use-loaded";
import { Checkups } from "./decisions/Checkups";
import { Conditions } from "./decisions/Conditions";
import { DecisionDrawer } from "./decisions/DecisionDrawer";
import { ExceptionDrawer } from "./decisions/ExceptionDrawer";
import { Exceptions } from "./decisions/Exceptions";
import { Register } from "./decisions/Register";
import "./DecisionsPage.css";

/** Someone who has none to look at again. */
const none = () => Promise.resolve([]);

/**
 * What was decided, and what's still owed on it. #/decisions/<id> opens one record's trail over it.
 */
export function DecisionsPage({ api: { decisions: api, systems }, me, path }: PageProps) {
  const can = (action: string) => me.can.includes(action);
  const [filter, setFilter] = useState<RegisterFilter>({});
  /** Goes up when a record may have changed, so the register is read again. */
  const [version, setVersion] = useState(0);
  const [says, setSays] = useState<string | null>(null);

  const exceptions = useLoaded(api.exceptions);
  const conditions = useLoaded(api.conditions);

  const checks = me.can.includes("checkups.say");
  const again = useLoaded(checks ? systems.checkups : none);

  const refresh = () => {
    setVersion((now) => now + 1);
    for (const each of [exceptions, conditions, again]) each.reload().catch(() => undefined);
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
        title="Decisions"
        line="What was decided, by whom, and what still has to happen."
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
      {conditions.error && <ErrorNotice>Conditions: {conditions.error}</ErrorNotice>}
      {conditions.data && (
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
      {exceptions.data && <Exceptions list={exceptions.data} opensRules={can("rules.read")} />}

      {again.error && <ErrorNotice>Decisions to check again: {again.error}</ErrorNotice>}
      {again.data && (
        <Checkups
          api={systems}
          list={again.data}
          onDone={(words) => {
            setSays(words);
            refresh();
          }}
        />
      )}

      <Register api={api} filter={filter} onFilter={setFilter} version={version} />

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

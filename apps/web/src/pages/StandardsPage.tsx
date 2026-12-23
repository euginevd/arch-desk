import { EmptyState, ErrorNotice, Loading, PageHeader, TabPanel, Tabs, Toast } from "@arch-desk/ui";
import { useState } from "react";
import type { PageProps } from "../menu";
import { go } from "../route";
import { useLoaded } from "../use-loaded";
import { ChangesDrawer } from "./rules/ChangesDrawer";
import { RulesConnection } from "./rules/Connection";
import { RuleDrawer } from "./rules/RuleDrawer";
import { RuleList } from "./rules/RuleList";
import { TopStrip, Waiting } from "./rules/TopStrip";
import "./facts.css";
import "./rules/rules.css";

/** The rules in use, and any new version waiting. */
function InUse({ api, me, path }: PageProps) {
  const { data, error, reload } = useLoaded(api.rules.standards);
  const [checking, setChecking] = useState<number | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const rule = path[0] === "connection" ? undefined : path[0];

  return (
    <>
      {error && <ErrorNotice>{error}</ErrorNotice>}
      {!data && !error && <Loading>Loading the rules…</Loading>}
      {data?.repo && <TopStrip standards={data} me={me} />}
      {data?.waiting && (
        <Waiting
          waiting={data.waiting}
          inUse={data.inUse?.number ?? null}
          me={me}
          onCheck={setChecking}
        />
      )}
      {data &&
        (data.inUse ? (
          <RuleList key={data.inUse.number} rules={data.rules} />
        ) : (
          <EmptyState title={data.repo ? "No rules in use yet." : "No rules yet."}>
            {data.repo
              ? "No review can start until a rules owner publishes the first version."
              : "They come from your Git repo, once an administrator connects it under Connection."}
          </EmptyState>
        ))}
      {rule && (
        <RuleDrawer
          key={rule}
          api={api.rules}
          id={rule}
          onClose={() => {
            go("standards");
          }}
        />
      )}
      {checking !== null && (
        <ChangesDrawer
          api={api.rules}
          version={checking}
          canPublish={me.can.includes("rules.publish")}
          onClose={() => {
            setChecking(null);
          }}
          onPublished={async () => {
            setChecking(null);
            setDone(`Published rules version ${String(checking)}.`);
            await reload();
          }}
        />
      )}
      <Toast
        message={done}
        onClose={() => {
          setDone(null);
        }}
      />
    </>
  );
}

const TABS = [
  { id: "rules", label: "Rules in use" },
  { id: "connection", label: "Connection" },
] as const;

/** #/standards/connection is the rules repo and its versions. #/standards/<rule> opens one rule. */
export function StandardsPage(props: PageProps) {
  // Only an administrator and a rules owner deal with the repo. Everyone else just reads the rules.
  const connects = props.me.can.includes("rules.versions");
  const tab = connects && props.path[0] === "connection" ? "connection" : "rules";
  return (
    <>
      <PageHeader
        title="Standards"
        line="The principles, standards and patterns every design is checked against."
      />
      {connects ? (
        <>
          <Tabs
            label="Standards"
            tabs={TABS}
            current={tab}
            onChange={(id) => {
              go(...(id === "connection" ? ["standards", id] : ["standards"]));
            }}
          />
          <div>
            <TabPanel id={tab}>
              {tab === "connection" ? <RulesConnection {...props} /> : <InUse {...props} />}
            </TabPanel>
          </div>
        </>
      ) : (
        <InUse {...props} />
      )}
    </>
  );
}

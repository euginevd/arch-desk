import { Badge, EmptyState, ErrorNotice, Loading, Panel, Toast } from "@arch-desk/ui";
import { useState } from "react";
import type { PageProps } from "../../menu";
import { useLoaded } from "../../use-loaded";
import { ChangesDrawer } from "./ChangesDrawer";
import { connectAndLoad } from "./connect";
import { ConnectForm } from "./ConnectForm";
import { ConnectionPanel } from "./ConnectionPanel";
import { NewVersion } from "./NewVersion";
import { VersionsPanel } from "./VersionsPanel";
import "../facts.css";
import "./rules.css";
import "./connection.css";

/** The rules repo and its versions. An administrator connects it, and a rules owner publishes. */
export function RulesConnection({ api, me }: PageProps) {
  const { data, error, reload } = useLoaded(api.rules.setUp);
  const [changing, setChanging] = useState(false);
  const [checking, setChecking] = useState<number | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const can = (action: string) => me.can.includes(action);

  if (error) return <ErrorNotice>{error}</ErrorNotice>;
  if (!data) return <Loading>Loading the rules connection…</Loading>;
  const { connection, versions, inUse, installUrl, suggested } = data;
  const newest = versions[0];
  const waiting = newest && newest.number > (inUse ?? 0) ? newest : null;

  const form = (
    <ConnectForm
      now={connection}
      suggested={suggested}
      installUrl={installUrl}
      onConnect={async (repo, branch) => {
        const made = await connectAndLoad(api.rules, repo, branch);
        await reload();
        setChanging(false);
        setDone(
          made.problem
            ? `Connected ${made.connection.repo}, but its rules didn't load: ${made.problem}`
            : `Connected ${made.connection.repo}, and loaded version ${String(made.loaded)}.`,
        );
      }}
      onCancel={
        connection
          ? () => {
              setChanging(false);
            }
          : null
      }
    />
  );

  return (
    <div className="rules-connection">
      {!connection &&
        (can("rules.connect") ? (
          <Panel title="Connect your rules repo" actions={<Badge>Not connected</Badge>}>
            {form}
          </Panel>
        ) : (
          <EmptyState title="No rules repo yet.">
            An administrator connects it here. Then you check each version and publish it.
          </EmptyState>
        ))}
      {connection && (
        <ConnectionPanel
          connection={connection}
          inUse={inUse}
          me={me}
          onSync={async () => {
            const { isNew, version } = await api.rules.sync();
            await reload();
            const name = `version ${String(version.number)}`;
            setDone(isNew ? `Loaded ${name}.` : `Checked the repo. Nothing is new since ${name}.`);
          }}
          onChange={
            can("rules.connect") && !changing
              ? () => {
                  setChanging(true);
                }
              : null
          }
        />
      )}
      {connection && changing && <Panel title="Change the repo">{form}</Panel>}
      {waiting && (
        <NewVersion
          version={waiting}
          inUse={inUse}
          canPublish={can("rules.publish")}
          onCheck={() => {
            setChecking(waiting.number);
          }}
        />
      )}
      {versions.length > 0 && <VersionsPanel versions={versions} />}
      {checking !== null && (
        <ChangesDrawer
          api={api.rules}
          version={checking}
          canPublish={can("rules.publish")}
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
    </div>
  );
}

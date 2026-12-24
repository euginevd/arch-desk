import { Badge, EmptyState, ErrorNotice, Loading, Panel, Toast } from "@arch-desk/ui";
import { useState } from "react";
import type { PageProps } from "../../menu";
import { peekGitHub } from "../../github-return";
import { useLoaded } from "../../use-loaded";
import { ChangesDrawer } from "./ChangesDrawer";
import { connectAndLoad } from "./connect";
import { ConnectionPanel } from "./ConnectionPanel";
import { NewVersion } from "./NewVersion";
import { Sources } from "./Sources";
import { VersionsPanel } from "./VersionsPanel";
import "../facts.css";
import "./rules.css";
import "./connection.css";

/** Where the rules come from, and their versions. An administrator connects them, and a rules owner publishes. */
export function RulesConnection({ api, me }: PageProps) {
  const { data, error, reload } = useLoaded(api.rules.setUp);
  const [changing, setChanging] = useState(() => peekGitHub() !== null);
  const [checking, setChecking] = useState<number | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const can = (action: string) => me.can.includes(action);

  if (error) return <ErrorNotice>{error}</ErrorNotice>;
  if (!data) return <Loading>Loading the rules connection…</Loading>;
  const { connection, versions, inUse } = data;
  const newest = versions[0];
  const waiting = newest && newest.number > (inUse ?? 0) ? newest : null;

  const form = (
    <Sources
      api={api.rules}
      now={connection}
      account={data.gitHubAccount}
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
      onUpload={async (files) => {
        const { isNew, version } = await api.rules.upload(files);
        await reload();
        setChanging(false);
        const name = `version ${String(version.number)}`;
        setDone(isNew ? `Loaded ${name}.` : `Those are the same files as ${name}.`);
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
          <Panel title="Connect your standards" actions={<Badge>Not connected</Badge>}>
            {form}
          </Panel>
        ) : (
          <EmptyState title="No standards yet.">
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
          onRemove={
            can("rules.connect")
              ? async () => {
                  await api.rules.disconnect();
                  setChanging(false);
                  await reload();
                  setDone(`Removed the connection to ${connection.repo}.`);
                }
              : null
          }
          onChange={
            can("rules.connect") && !changing
              ? () => {
                  setChanging(true);
                }
              : null
          }
        />
      )}
      {connection && changing && <Panel title="Change where they come from">{form}</Panel>}
      {waiting && (
        <NewVersion
          version={waiting}
          inUse={inUse}
          uploaded={connection?.access === "upload"}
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

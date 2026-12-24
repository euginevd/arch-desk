import { ButtonLink, ErrorNotice, Loading, Panel, Toast } from "@arch-desk/ui";
import { useState } from "react";
import type { PageProps } from "../../menu";
import { peekGitHub } from "../../github-return";
import { href } from "../../route";
import { useLoaded } from "../../use-loaded";
import { connectAndLoad } from "./connect";
import { ConnectionPanel } from "./ConnectionPanel";
import { Sources } from "./Sources";
import { count } from "./words";
import "../facts.css";
import "./rules.css";
import "./connection.css";

/** What else a company will connect. Shown so they know it's planned, with nothing behind it yet. */
const LATER = [
  { title: "Authentication", names: ["Okta", "Entra ID", "Other SAML or OIDC"] },
  { title: "Ticketing", names: ["Jira", "ServiceNow"] },
  { title: "Notifications", names: ["Slack", "Teams", "Email"] },
];

/** What arch-desk is hooked up to. The standards' versions are in Rules. */
export function RulesConnection({ api, me }: PageProps) {
  const { data, error, reload } = useLoaded(api.rules.setUp);
  const [changing, setChanging] = useState(() => peekGitHub() !== null);
  const [done, setDone] = useState<string | null>(null);
  const can = (action: string) => me.can.includes(action);

  if (error) return <ErrorNotice>{error}</ErrorNotice>;
  if (!data) return <Loading>Loading the rules connection…</Loading>;
  const { connection, versions, inUse } = data;
  const newest = versions[0];
  const waiting = newest && newest.number > (inUse ?? 0) ? newest : null;

  const panel = connection && (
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
              await reload();
              setDone(`Removed the connection to ${connection.repo}.`);
            }
          : null
      }
      onChange={
        can("rules.connect")
          ? () => {
              setChanging(true);
            }
          : null
      }
    />
  );
  const form = (
    <Sources
      api={api.rules}
      now={connection}
      account={data.gitHubAccount}
      ask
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
        connection && changing
          ? () => {
              setChanging(false);
            }
          : null
      }
      liveFirst
      connected={panel}
      changing={changing}
    />
  );

  return (
    <div className="rules-connection">
      {waiting && (
        <section className="rules-new" aria-label="A new version">
          <span>
            <b>
              Version {waiting.number}{" "}
              {waiting.status === "broken"
                ? `has ${count(waiting.problems.length, "problem")}`
                : can("rules.publish")
                  ? "is ready to check"
                  : "is waiting for an architect"}
            </b>
            <small>
              {inUse === null
                ? "No review can start until one is published."
                : `Reviews keep using version ${String(inUse)} until then.`}
            </small>
          </span>
          {can("rules.publish") && <ButtonLink href={href("standards")}>Open Rules</ButtonLink>}
        </section>
      )}
      <Panel title="Sources">
        {can("rules.connect")
          ? form
          : (panel ?? <p className="muted">An admin connects your standards here.</p>)}
      </Panel>
      <div className="connect-later">
        {LATER.map(({ title, names }) => (
          <Panel key={title} title={title}>
            <ul className="rows">
              {names.map((name) => (
                <li key={name}>
                  <span>{name}</span>
                  <small className="muted">Coming soon</small>
                </li>
              ))}
            </ul>
          </Panel>
        ))}
      </div>
      <Toast
        message={done}
        onClose={() => {
          setDone(null);
        }}
      />
    </div>
  );
}

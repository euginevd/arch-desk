import { Badge, Button, ErrorNotice, LinkButton, Panel } from "@arch-desk/ui";
import type { Connection, Me } from "../../api";
import { useChange } from "../../use-loaded";
import { when } from "../../when";

interface ConnectionPanelProps {
  connection: Connection;
  inUse: number | null;
  me: Me;
  onSync: () => Promise<void>;
  /** Null for someone who can't connect a repo, or while the form is open. */
  onChange: (() => void) | null;
}

/** The repo that's connected, and Sync now. */
export function ConnectionPanel({ connection, inUse, me, onSync, onChange }: ConnectionPanelProps) {
  const { busy, error, run } = useChange();
  const { repo, branch, access, connectedBy, connectedAt, lastSyncedAt } = connection;
  const uploaded = access === "upload";
  const facts = [
    ...(uploaded
      ? [{ label: "Source", says: repo }]
      : [
          { label: "Repo", says: <span className="mono">{repo}</span> },
          { label: "Branch", says: <span className="mono">{branch}</span> },
          {
            label: "Access",
            says:
              access === "app"
                ? "Read only, through your GitHub App"
                : "None yet. Connect GitHub again to sync it",
          },
        ]),
    { label: "Version", says: inUse === null ? "None in use yet" : `${String(inUse)}, in use now` },
    {
      label: uploaded ? "Last uploaded" : "Last synced",
      says: lastSyncedAt ? when(lastSyncedAt) : "Not yet",
    },
    { label: "Connected", says: `${when(connectedAt)}, by ${connectedBy}` },
  ];
  return (
    <Panel
      title={uploaded ? "Uploaded files" : "Git repo"}
      actions={<Badge tone="good">Connected</Badge>}
    >
      <dl className="facts">
        {facts.map(({ label, says }) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{says}</dd>
          </div>
        ))}
      </dl>
      {error && <ErrorNotice>{error}</ErrorNotice>}
      <div className="actions">
        {me.can.includes("rules.sync") && !uploaded && (
          <Button
            // The first sync is the one thing to do next.
            variant={lastSyncedAt ? "secondary" : "primary"}
            disabled={busy}
            onClick={() => void run(onSync)}
          >
            {busy ? "Reading the rules…" : "Sync now"}
          </Button>
        )}
        {onChange && uploaded && <Button onClick={onChange}>Upload again</Button>}
        {onChange && !uploaded && (
          <LinkButton onClick={onChange}>Change where they come from</LinkButton>
        )}
      </div>
    </Panel>
  );
}

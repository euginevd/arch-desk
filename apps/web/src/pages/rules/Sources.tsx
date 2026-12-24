import { type ReactNode, useState } from "react";
import type { Connection, RulesApi, Upload } from "../../api";
import { peekGitHub } from "../../github-return";
import { ConnectForm } from "./ConnectForm";
import { UploadForm } from "./UploadForm";
import "./sources.css";

/** Where a company may keep its standards. */
const SOURCES = [
  { id: "confluence", name: "Confluence", says: null },
  { id: "sharepoint", name: "SharePoint", says: null },
  { id: "github", name: "GitHub", says: "Synced from your repo" },
  { id: "files", name: "File upload", says: "Files, folders, zips" },
] as const;
type Source = "github" | "files";

interface SourcesProps {
  api: RulesApi;
  /** What's connected now, or null the first time. */
  now: Connection | null;
  /** Whose GitHub account the app is in, once there is one. */
  account?: string | null | undefined;
  /** Shows the repo and branch before connecting again. */
  ask?: boolean;
  onConnect: (repo: string, branch: string) => Promise<void>;
  onUpload: (files: readonly Upload[]) => Promise<void>;
  onCancel?: (() => void) | null;
  /** In Connections: what to show for the source that's connected, in place of its form. */
  connected?: ReactNode;
  /** In Connections: the connected source's form is open, to upload or connect it again. */
  changing?: boolean;
  /** In Connections, which leads with the sources that work. */
  liveFirst?: boolean;
}

/** Picks where the standards come from, then connects or uploads them. */
export function Sources({
  api,
  now,
  account,
  ask = false,
  onConnect,
  onUpload,
  onCancel = null,
  connected,
  changing = false,
  liveFirst = false,
}: SourcesProps) {
  const [source, setSource] = useState<Source | null>(() =>
    peekGitHub() ? "github" : now && (now.access === "upload" ? "files" : "github"),
  );
  const using: Source | null = now && (now.access === "upload" ? "files" : "github");
  // Connections leads with the ones that work.
  const listed = liveFirst
    ? [...SOURCES].sort((a, b) => Number(b.says !== null) - Number(a.says !== null))
    : SOURCES;
  const form = !connected || changing || source !== using;
  return (
    <>
      <ul className="sources" aria-label="Where your standards are kept">
        {listed.map(({ id, name, says }) => (
          <li key={id}>
            <button
              type="button"
              disabled={!says}
              aria-pressed={says ? source === id : undefined}
              onClick={() => {
                if (id === "github" || id === "files") setSource(id);
              }}
            >
              <b>{name}</b>
              <small>{connected && id === using ? "Connected" : (says ?? "Coming soon")}</small>
            </button>
          </li>
        ))}
      </ul>
      {connected && !form && <div className="source-form">{connected}</div>}
      {connected && source && source !== using && now && (
        <p className="muted small source-swap">
          One source works at a time for now, so this takes the place of {now.repo}.
        </p>
      )}
      {form && source === "github" && (
        <div className="source-form">
          <ConnectForm
            account={account ?? null}
            ask={ask}
            api={api}
            now={now?.access === "upload" ? null : now}
            onConnect={onConnect}
            onCancel={onCancel}
          />
        </div>
      )}
      {form && source === "files" && (
        <div className="source-form">
          <UploadForm onUpload={onUpload} onCancel={onCancel} />
        </div>
      )}
    </>
  );
}

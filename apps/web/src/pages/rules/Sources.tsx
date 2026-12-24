import { useState } from "react";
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
  onConnect: (repo: string, branch: string) => Promise<void>;
  onUpload: (files: readonly Upload[]) => Promise<void>;
  onCancel?: (() => void) | null;
}

/** Picks where the standards come from, then connects or uploads them. */
export function Sources({ api, now, account, onConnect, onUpload, onCancel = null }: SourcesProps) {
  const [source, setSource] = useState<Source | null>(() =>
    peekGitHub() ? "github" : now && (now.access === "upload" ? "files" : "github"),
  );
  return (
    <>
      <ul className="sources" aria-label="Where your standards are kept">
        {SOURCES.map(({ id, name, says }) => (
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
              <small>{says ?? "Coming soon"}</small>
            </button>
          </li>
        ))}
      </ul>
      {source === "github" && (
        <div className="source-form">
          <ConnectForm
            account={account ?? null}
            api={api}
            now={now?.access === "upload" ? null : now}
            onConnect={onConnect}
            onCancel={onCancel}
          />
        </div>
      )}
      {source === "files" && (
        <div className="source-form">
          <UploadForm onUpload={onUpload} onCancel={onCancel} />
        </div>
      )}
    </>
  );
}

import { Button, EmptyState, ErrorNotice, Loading, Panel } from "@arch-desk/ui";
import type { PageProps } from "../../menu";
import { useChange, useLoaded } from "../../use-loaded";
import { when } from "../../when";

/** Newest first, a page at a time. There's nothing here to change: the server has no way to. */
export function AuditSection({ api }: PageProps) {
  const { data: log, error: loadError, set } = useLoaded(api.settings.audit);
  const { busy, error, run } = useChange();

  const older = (before: number) =>
    run(async () => {
      const page = await api.settings.audit(before);
      set((now) => ({ entries: [...(now?.entries ?? []), ...page.entries], next: page.next }));
    });

  if (loadError) return <ErrorNotice>{loadError}</ErrorNotice>;
  if (!log) return <Loading>Loading the audit log…</Loading>;
  if (!log.entries.length) return <EmptyState title="Nothing has changed yet." />;
  return (
    <Panel label="Audit log">
      <ul className="rows">
        {log.entries.map((entry) => (
          <li key={entry.id}>
            <span>
              {entry.what}
              <small>{entry.by ?? "arch-desk"}</small>
            </span>
            <time className="muted small" dateTime={entry.at}>
              {when(entry.at)}
            </time>
          </li>
        ))}
      </ul>
      {error && <ErrorNotice>{error}</ErrorNotice>}
      {log.next !== null && (
        <Button variant="secondary" disabled={busy} onClick={() => void older(log.next as number)}>
          {busy ? "Loading…" : "Show older"}
        </Button>
      )}
    </Panel>
  );
}

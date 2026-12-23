import { Button, ErrorNotice, Notice, Panel } from "@arch-desk/ui";
import { useState } from "react";
import type { Provider } from "../../api";
import { useChange } from "../../use-loaded";
import { day, when } from "../../when";

interface ProviderPanelProps {
  provider: Provider;
  /** Null for someone who can't confirm it. */
  onConfirm: (() => Promise<void>) | null;
}

/**
 * What the model's provider keeps of a design. No design is sent until an administrator says it
 * suits, because whether it does is between the organisation and the provider.
 */
export function ProviderPanel({ provider, onConfirm }: ProviderPanelProps) {
  const { busy, error, run } = useChange();
  const [read, setRead] = useState(false);
  const { name, facts, agree, sources, needed, confirmed } = provider;
  return (
    <Panel title={`What ${name} keeps`}>
      {needed && (
        <Notice tone="warn">
          {onConfirm
            ? `No design is sent to ${name} until you confirm this.`
            : `No design is sent to ${name} until an administrator confirms this.`}
        </Notice>
      )}
      <ul className="provider-facts">
        {facts.map((fact) => (
          <li key={fact}>{fact}</li>
        ))}
      </ul>
      <p>{agree}</p>
      <p className="muted small provider-sources">
        Checked {day(provider.checkedOn)} against its own pages:{" "}
        {sources.map(({ title, url }, i) => (
          <span key={url}>
            {i > 0 && ", "}
            <a href={url} target="_blank" rel="noreferrer">
              {title}
            </a>
          </span>
        ))}
        .{confirmed && ` ${confirmed.by} confirmed this (${when(confirmed.at)}).`}
      </p>
      {needed && onConfirm && (
        <form
          className="provider-form"
          onSubmit={(event) => {
            event.preventDefault();
            void run(onConfirm);
          }}
        >
          <label className="provider-read">
            <input
              type="checkbox"
              checked={read}
              onChange={(event) => {
                setRead(event.target.checked);
              }}
            />
            I&apos;ve read this, and it suits the designs we&apos;ll send.
          </label>
          {error && <ErrorNotice>{error}</ErrorNotice>}
          <div className="actions">
            <Button type="submit" disabled={busy || !read}>
              Confirm
            </Button>
          </div>
        </form>
      )}
    </Panel>
  );
}

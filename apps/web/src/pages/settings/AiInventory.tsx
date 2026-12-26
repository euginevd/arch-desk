import { Button, ErrorNotice, Field, Input, Panel } from "@arch-desk/ui";
import { useState } from "react";
import type { SettingsApi } from "../../api";
import { useChange, useLoaded } from "../../use-loaded";

/** The organisation's own list of AI systems, such as ServiceNow's. Reviewers' Systems page links to it. */
export function AiInventory({ api }: { api: SettingsApi }) {
  const { data, error: unread } = useLoaded(api.aiInventory);
  const [typed, setTyped] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const { busy, error, run } = useChange();
  const url = typed ?? data ?? "";
  return (
    <Panel title="AI inventory">
      <form
        className="workspace-form"
        onSubmit={(event) => {
          event.preventDefault();
          void run(async () => {
            await api.linkAiInventory(url.trim() || null);
            setDone(true);
          });
        }}
      >
        <Field
          label="Its address"
          hint="Where you keep your list of AI systems, such as ServiceNow. The Systems page links to it."
        >
          <Input
            type="url"
            maxLength={500}
            placeholder="https://"
            value={url}
            onChange={(event) => {
              setTyped(event.target.value);
              setDone(false);
            }}
          />
        </Field>
        {(error ?? unread) && <ErrorNotice>{error ?? unread}</ErrorNotice>}
        <div className="actions">
          <Button type="submit" disabled={busy || typed === null}>
            Save
          </Button>
          <span className="muted small" role="status">
            {done && "Saved."}
          </span>
        </div>
      </form>
    </Panel>
  );
}

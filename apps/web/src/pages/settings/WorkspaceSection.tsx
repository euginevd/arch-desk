import { Button, ErrorNotice, Field, Input, Panel } from "@arch-desk/ui";
import { useState } from "react";
import { LogoPicker } from "../../components/LogoPicker";
import type { PageProps } from "../../menu";
import { useChange } from "../../use-loaded";
import { AiInventory } from "./AiInventory";
import { EmailsSection } from "./EmailsSection";
import { KeepDesigns } from "./KeepDesigns";
import { ThisInstall } from "./ThisInstall";

/** The company, this install, how long designs stay, and what people were emailed. */
export function WorkspaceSection(props: PageProps) {
  const { api, me, refresh } = props;
  const [name, setName] = useState(me.workspace);
  const [done, setDone] = useState("");
  const { busy, error, run } = useChange();

  async function save(work: () => Promise<unknown>, words: string) {
    setDone("");
    const worked = await run(async () => {
      await work();
      await refresh();
    });
    if (worked) setDone(words);
  }

  return (
    <div className="workspace-page">
      <div>
        <Panel title="Your company">
          <form
            className="workspace-form"
            onSubmit={(event) => {
              event.preventDefault();
              void save(() => api.settings.rename(name.trim()), "Name saved.");
            }}
          >
            <LogoPicker api={api.settings} me={me} busy={busy} save={save} />
            <Field label="Company name" hint="Shows at the top of every page and document.">
              <Input
                required
                maxLength={60}
                autoComplete="organization"
                value={name}
                onChange={(event) => {
                  setName(event.target.value);
                  setDone("");
                }}
              />
            </Field>
            {error && <ErrorNotice>{error}</ErrorNotice>}
            <div className="actions">
              <Button type="submit" disabled={busy || !name.trim()}>
                Save
              </Button>
              <span className="muted small" role="status">
                {done}
              </span>
            </div>
          </form>
        </Panel>
        {me.features.includes("systems") && <AiInventory api={api.settings} />}
        {me.can.includes("overview.read") && <ThisInstall api={api.home} me={me} />}
      </div>
      <KeepDesigns api={api.settings} />
      {me.features.includes("emails") && (
        <Panel title="Sent emails" className="workspace-emails">
          <EmailsSection {...props} />
        </Panel>
      )}
    </div>
  );
}

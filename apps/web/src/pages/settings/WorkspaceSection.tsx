import { Button, ErrorNotice, Field, Input, LinkButton, Panel } from "@arch-desk/ui";
import { useRef, useState } from "react";
import { WorkspaceTile } from "../../components/WorkspaceTile";
import type { PageProps } from "../../menu";
import { useChange } from "../../use-loaded";
import { KeepDesigns } from "./KeepDesigns";

/** The server's own limit. Checking here saves sending a big file to be told no. */
const LOGO_KB = 256;

export function WorkspaceSection({ api, me, refresh }: PageProps) {
  const [name, setName] = useState(me.workspace);
  const [done, setDone] = useState("");
  const { busy, error, run, setError } = useChange();
  const picker = useRef<HTMLInputElement>(null);

  async function save(work: () => Promise<unknown>, words: string) {
    setDone("");
    const worked = await run(async () => {
      await work();
      await refresh();
    });
    if (worked) setDone(words);
  }

  function pick(file: File | undefined) {
    if (!file) return;
    if (file.size > LOGO_KB * 1024) {
      setDone("");
      setError(`That's too big. A logo can be ${String(LOGO_KB)} KB at most.`);
      return;
    }
    void save(() => api.settings.setLogo(file), "Logo saved.");
  }

  return (
    <>
      <Panel label="Workspace">
        <form
          className="workspace-form"
          onSubmit={(event) => {
            event.preventDefault();
            void save(() => api.settings.rename(name.trim()), "Name saved.");
          }}
        >
          <div className="workspace-logo">
            <WorkspaceTile name={me.workspace} logo={me.logo} />
            <Button variant="secondary" disabled={busy} onClick={() => picker.current?.click()}>
              Upload a logo
            </Button>
            {me.logo && (
              <LinkButton
                disabled={busy}
                onClick={() => void save(() => api.settings.removeLogo(), "Logo removed.")}
              >
                Remove
              </LinkButton>
            )}
            <span className="muted small">PNG, JPEG or WebP, up to {LOGO_KB} KB.</span>
            <input
              ref={picker}
              type="file"
              hidden
              aria-label="Company logo"
              accept="image/png,image/jpeg,image/webp"
              onChange={(event) => {
                pick(event.target.files?.[0]);
                // So the same file can be picked again after a problem.
                event.target.value = "";
              }}
            />
          </div>
          <Field label="Company name" hint="Shows under your name at the top right.">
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
      <KeepDesigns api={api.settings} />
    </>
  );
}

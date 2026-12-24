import { ErrorNotice, Panel, Switch } from "@arch-desk/ui";
import type { SettingsApi } from "../../api";
import { useChange, useLoaded } from "../../use-loaded";

/** Whether requesters can copy the solution design prompt for the AI tool their company approves. */
export function CopyPrompt({ api }: { api: Pick<SettingsApi, "copyPrompt" | "letCopyPrompt"> }) {
  const { data, error, set } = useLoaded(api.copyPrompt);
  const { busy, error: refused, run } = useChange();
  const problem = error ?? refused;
  const title = "Let people copy the solution design prompt";
  return (
    <Panel
      title={title}
      actions={
        data && (
          <Switch
            checked={data.copyPrompt}
            label={title}
            disabled={busy}
            onClick={() =>
              void run(async () => {
                set(await api.letCopyPrompt(!data.copyPrompt));
              })
            }
          />
        )
      }
    >
      <p className="muted small">
        It puts the template and its instructions on the clipboard, for an AI tool your company
        approves.
      </p>
      {problem && <ErrorNotice>{problem}</ErrorNotice>}
    </Panel>
  );
}

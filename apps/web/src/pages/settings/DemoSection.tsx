import { Button, Dialog, ErrorNotice, Field, Input, Panel } from "@arch-desk/ui";
import { RotateCcw } from "lucide-react";
import { useState } from "react";
import type { PageProps } from "../../menu";
import { useChange } from "../../use-loaded";
import { DemoTests } from "./DemoTests";

const WORD = "reset";

/** What only a demo has: how its test runs are paid for, and a way back to its first day. */
export function DemoSection(props: PageProps) {
  return (
    <>
      <DemoTests api={props.api.settings} />
      <Reset {...props} />
    </>
  );
}

/** Takes a demo back to its first day, for the next run through. */
function Reset({ api, refresh }: PageProps) {
  const [asking, setAsking] = useState(false);
  const [typed, setTyped] = useState("");
  const { busy, error, run } = useChange();

  const reset = async () => {
    const worked = await run(async () => {
      await api.settings.resetDemo();
      await refresh();
    });
    if (worked) window.location.hash = "#/overview";
  };

  return (
    <Panel title="Reset this demo">
      <p>It goes back to its first day, ready to set up again.</p>
      <ul className="demo-goes">
        <li>
          <b>Cleared:</b> designs, drafts, reviews, decisions, messages, uploaded files and the
          audit log.
        </li>
        <li>
          <b>Disconnected:</b> the repo or files your standards came from, with every version. The
          repo itself isn&apos;t touched.
        </li>
        <li>
          <b>Kept:</b> your GitHub app, so you can connect the repo again without setting it up.
        </li>
        <li>
          <b>Back to the start:</b> products, AI model, budget, company name and logo, and the five
          people it opens with.
        </li>
      </ul>
      <div className="actions">
        <Button
          variant="secondary"
          onClick={() => {
            setTyped("");
            setAsking(true);
          }}
        >
          <RotateCcw size={16} strokeWidth={1.75} aria-hidden="true" />
          Reset the demo
        </Button>
      </div>
      {asking && (
        <Dialog
          title="Reset the demo?"
          onClose={() => {
            setAsking(false);
          }}
          actions={
            <>
              <Button disabled={busy || typed.trim() !== WORD} onClick={() => void reset()}>
                {busy ? "Resetting…" : "Reset everything"}
              </Button>
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => {
                  setAsking(false);
                }}
              >
                Cancel
              </Button>
            </>
          }
        >
          <p>
            Everything but your GitHub app goes, signed decisions included. You can&apos;t undo this
            here.
          </p>
          <Field label={`Type ${WORD} to go on`}>
            <Input
              data-autofocus
              autoCapitalize="none"
              autoComplete="off"
              value={typed}
              onChange={(event) => {
                setTyped(event.target.value);
              }}
            />
          </Field>
          {error && <ErrorNotice>{error}</ErrorNotice>}
        </Dialog>
      )}
    </Panel>
  );
}

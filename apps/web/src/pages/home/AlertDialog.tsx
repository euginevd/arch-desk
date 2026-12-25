import { Button, ButtonLink, Dialog, ErrorNotice, LinkButton } from "@arch-desk/ui";
import type { Alert } from "../../api";
import { href } from "../../route";
import { useChange } from "../../use-loaded";
import { when } from "../../when";
import "../facts.css";

/** Where to go about each kind. A review has nowhere: an admin can't open designs. */
const GO: Record<Alert["kind"], { to: string; says: string } | null> = {
  queue: { to: href("settings", "model"), says: "Open AI model" },
  review: null,
  findings: { to: href("agents"), says: "Open Agents" },
  "sign-ins": { to: href("security"), says: "Open Security" },
  "backup-admin": { to: href("settings", "people"), says: "Open People and roles" },
  budget: { to: href("settings", "model"), says: "Open the budget" },
};

interface AlertDialogProps {
  alert: Alert;
  /** An address when this person can open it. */
  reach: (to: string) => string | undefined;
  /** Marks it as handled. */
  onHandled: () => Promise<unknown>;
  onClose: () => void;
}

/** One alert: what happened, what to do, and a way to say it's dealt with. */
export function AlertDialog({ alert, reach, onHandled, onClose }: AlertDialogProps) {
  const { busy, error, run } = useChange();
  const go = GO[alert.kind];
  return (
    <Dialog
      title={alert.title}
      onClose={onClose}
      actions={
        <>
          <Button
            disabled={busy}
            data-autofocus
            onClick={() => {
              void run(onHandled).then((worked) => {
                if (worked) onClose();
              });
            }}
          >
            Mark as handled
          </Button>
          {go && reach(go.to) && (
            <ButtonLink variant="secondary" href={go.to}>
              {go.says}
            </ButtonLink>
          )}
          <LinkButton onClick={onClose}>Close</LinkButton>
        </>
      }
    >
      <p>{alert.detail}</p>
      <dl className="facts">
        <div>
          <dt>What to do</dt>
          <dd>{alert.todo}.</dd>
        </div>
        <div>
          <dt>Since</dt>
          <dd>{when(alert.openedAt)}</dd>
        </div>
        {alert.trace && (
          <div>
            <dt>In the log</dt>
            <dd>
              Look for the trace <code>{alert.trace}</code>
            </dd>
          </div>
        )}
      </dl>
      <p className="muted small">
        It closes by itself once the cause has gone. Mark it as handled to take it off Overview now.
      </p>
      {error && <ErrorNotice>{error}</ErrorNotice>}
    </Dialog>
  );
}

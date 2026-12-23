import { Avatar, Button, Dialog, ErrorNotice } from "@arch-desk/ui";
import type { Draft } from "../../api";
import "./Share.css";

/** Who on the team can open this draft. Each one is added or taken off as it's pressed. */
export function Share({
  sharing,
  team,
  busy,
  error,
  onShare,
  onClose,
}: {
  sharing: Draft["sharing"];
  team: string;
  busy: boolean;
  error: string | null;
  onShare: (person: string, on: boolean) => void;
  onClose: () => void;
}) {
  const people = [
    ...sharing.with.map((each) => ({ ...each, on: true })),
    ...sharing.others.map((each) => ({ ...each, on: false })),
  ].sort((a, b) => a.name.localeCompare(b.name));
  return (
    <Dialog
      title="Share this draft"
      onClose={onClose}
      actions={<Button onClick={onClose}>Done</Button>}
    >
      {people.length ? (
        <>
          <p>
            They can read and change all of it, and see the chat with Desk. Only you can submit it,
            delete it or see its private check.
          </p>
          <ul className="share" aria-label={`People in ${team}`}>
            {people.map(({ id, name, on }) => (
              <li key={id}>
                <Avatar name={name} />
                <span>
                  <b>{name}</b>
                  <small>{on ? "Can change it" : "Can't see it"}</small>
                </span>
                <Button
                  small
                  variant="secondary"
                  disabled={busy}
                  aria-label={on ? `Stop sharing with ${name}` : `Share with ${name}`}
                  onClick={() => {
                    onShare(id, !on);
                  }}
                >
                  {on ? "Stop sharing" : "Share"}
                </Button>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p>
          Nobody else in {team} works on designs yet. An administrator can add people to the team.
        </p>
      )}
      {error && <ErrorNotice>{error}</ErrorNotice>}
    </Dialog>
  );
}

import {
  Badge,
  Button,
  ErrorNotice,
  LinkButton,
  Loading,
  Notice,
  PageHeader,
  Panel,
  Table,
} from "@arch-desk/ui";
import { Building2, KeyRound } from "lucide-react";
import { useEffect, useState } from "react";
import type { Passkey } from "../api";
import type { PageProps } from "../menu";
import { go } from "../route";
import { passkeyProblem } from "../passkey-problem";
import { day } from "../when";

/** How this person signs in, from the menu under their name. */
export function PasskeysPage({ api: { session: api }, me }: PageProps) {
  const [keys, setKeys] = useState<Passkey[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [workLogin, setWorkLogin] = useState(false);

  useEffect(() => {
    let live = true;
    api.signInOptions().then(
      (options) => {
        if (live) setWorkLogin(options.workLogin);
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [api]);

  useEffect(() => {
    let live = true;
    api.passkeys().then(
      (list) => {
        if (live) setKeys(list);
      },
      (caught: unknown) => {
        if (live) setError(passkeyProblem(caught));
      },
    );
    return () => {
      live = false;
    };
  }, [api]);

  async function act(key: string, work: () => Promise<Passkey[]>, done: string) {
    setBusy(key);
    setError(null);
    setNote(null);
    try {
      setKeys(await work());
      setNote(done);
    } catch (caught) {
      setError(passkeyProblem(caught));
    } finally {
      setBusy(null);
    }
  }

  const add = () =>
    act(
      "add",
      async () => {
        await api.addPasskey(await api.passkeyLink());
        return api.passkeys();
      },
      "Passkey added. You can sign in with it now.",
    );

  /** The same one-time link an administrator would send, opened here at once. */
  const move = () =>
    act(
      "move",
      async () => {
        go("enrol", await api.passkeyLink());
        return keys ?? [];
      },
      "",
    );

  return (
    <>
      <PageHeader
        title="Manage passkeys"
        line="How you sign in. Adding or removing one needs a sign-in from the last 10 minutes."
      />

      <Panel
        title="Passkeys"
        note={
          keys === null
            ? ""
            : keys.length === 0
              ? "None yet."
              : keys.length === 1 && !me.mustMove
                ? "1 passkey. Add a second, on another device, so losing one doesn't lock you out."
                : `${String(keys.length)} passkey${keys.length === 1 ? "" : "s"}`
        }
        actions={
          !me.mustMove && (
            <Button disabled={busy !== null || keys === null} onClick={() => void add()}>
              <KeyRound size={16} strokeWidth={1.75} aria-hidden="true" />
              {busy === "add" ? "Waiting for your device…" : "Add a passkey"}
            </Button>
          )
        }
      >
        {error && <ErrorNotice>{error}</ErrorNotice>}
        {note && (
          <Notice tone="good" role="status">
            {note}
          </Notice>
        )}
        {keys === null ? (
          !error && <Loading>Loading your passkeys…</Loading>
        ) : keys.length === 0 ? null : (
          <Table label="Your passkeys">
            <thead>
              <tr>
                <th scope="col">Passkey</th>
                <th scope="col">Added</th>
                <th scope="col">Last used</th>
                <th scope="col">
                  <span className="visually-hidden">Remove</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {keys.map((k) => (
                <tr key={k.id}>
                  <td>
                    {k.label || "Passkey"}
                    {k.synced && <Badge tone="accent">Synced</Badge>}
                  </td>
                  <td>{day(k.addedAt)}</td>
                  <td>{k.lastUsedAt ? day(k.lastUsedAt) : "Not yet"}</td>
                  <td>
                    {keys.length > 1 && (
                      <LinkButton
                        disabled={busy !== null}
                        aria-label={`Remove ${k.label || "passkey"}`}
                        onClick={() =>
                          void act(k.id, () => api.removePasskey(k.id), "Passkey removed.")
                        }
                      >
                        Remove
                      </LinkButton>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Panel>

      {workLogin && (
        <Panel
          title="Your work login"
          actions={
            <Button variant="secondary" disabled={busy !== null} onClick={() => void move()}>
              <Building2 size={16} strokeWidth={1.75} aria-hidden="true" />
              Move to your work login
            </Button>
          }
        >
          {me.mustMove && (
            <p>
              Only the backup admin uses a passkey now. Yours still gets you to this step, the next
              time you sign in.
            </p>
          )}
          <p>
            Sign in the way you do for everything else at work. Your roles then come from your
            organisation, and your passkeys here stop working.
          </p>
        </Panel>
      )}
    </>
  );
}

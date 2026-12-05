import { useFocusHeading } from "@arcvault/web-core/useFocusHeading";
import { KeyRound, LoaderCircle } from "lucide-react";
import { useEffect, useState } from "react";
import type { Api, Passkey } from "../api";
import { passkeyProblem } from "../pages/SignInPage";

const day = new Intl.DateTimeFormat("en-AU", { day: "numeric", month: "short", year: "numeric" });

/** The desk's settings: for now, the architect's own passkeys. */
export function SettingsPage({ api }: { api: Api }) {
  const heading = useFocusHeading();
  const [keys, setKeys] = useState<Passkey[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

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

  return (
    <>
      <header className="page-head">
        <p className="eyebrow">Architect desk</p>
        <h1 ref={heading} tabIndex={-1}>
          Settings
        </h1>
        <p className="page-lede">
          Your passkeys. Adding or removing one needs a sign-in from the last 10 minutes.
        </p>
      </header>

      <section className="findings passkeys" aria-labelledby="passkeys-title">
        <div className="map-head">
          <h2 id="passkeys-title" className="eyebrow">
            Passkeys
          </h2>
          <span className="map-counts">
            {keys === null
              ? ""
              : keys.length === 1
                ? "1 passkey. Add a second, on another device, so losing one doesn't lock you out."
                : `${String(keys.length)} passkeys`}
          </span>
          <span className="threat-actions">
            <button
              type="button"
              className="button primary"
              disabled={busy !== null || keys === null}
              onClick={() => void add()}
            >
              <KeyRound size={16} strokeWidth={1.75} aria-hidden="true" />
              {busy === "add" ? "Waiting for your device…" : "Add a passkey"}
            </button>
          </span>
        </div>
        {error && (
          <p role="alert" className="field-error">
            {error}
          </p>
        )}
        {note && (
          <p role="status" className="field-note">
            {note}
          </p>
        )}
        {keys === null ? (
          !error && (
            <p role="status" className="checking">
              <LoaderCircle className="spin" size={16} strokeWidth={1.75} aria-hidden="true" />
              Loading your passkeys…
            </p>
          )
        ) : (
          <table className="threat-table">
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
                    {k.synced && <span className="passkey-synced">Synced</span>}
                  </td>
                  <td>{day.format(new Date(k.addedAt))}</td>
                  <td>{k.lastUsedAt ? day.format(new Date(k.lastUsedAt)) : "Not yet"}</td>
                  <td>
                    {keys.length > 1 && (
                      <button
                        type="button"
                        className="link-button"
                        disabled={busy !== null}
                        aria-label={`Remove ${k.label || "passkey"}`}
                        onClick={() =>
                          void act(k.id, () => api.removePasskey(k.id), "Passkey removed.")
                        }
                      >
                        Remove
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}

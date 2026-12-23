import {
  Button,
  Dialog,
  ErrorNotice,
  Field,
  Input,
  LinkButton,
  Loading,
  Panel,
} from "@arch-desk/ui";
import { useState } from "react";
import type { Retention, SettingsApi } from "../../api";
import { useChange, useLoaded } from "../../use-loaded";

const versions = (n: number) => (n === 1 ? "1 version" : `${n.toLocaleString("en-AU")} versions`);

/** How long uploaded designs are kept. What goes can't come back, so the person is told how many. */
export function KeepDesigns({ api }: { api: SettingsApi }) {
  const { data, error, set } = useLoaded(api.retention);
  if (error) return <ErrorNotice>{error}</ErrorNotice>;
  if (!data) return <Loading>Loading how long designs are kept…</Loading>;
  return <KeepForm api={api} now={data} onSaved={set} />;
}

function KeepForm({
  api,
  now,
  onSaved,
}: {
  api: SettingsApi;
  now: Retention;
  onSaved: (next: Retention) => void;
}) {
  const { busy, error, run } = useChange();
  const [days, setDays] = useState(now.days?.toString() ?? "");
  const [asking, setAsking] = useState<{ days: number; due: number } | null>(null);
  const [done, setDone] = useState("");

  const save = (to: number | null) =>
    run(async () => {
      onSaved(await api.keepFor(to));
      setAsking(null);
      setDays(to?.toString() ?? "");
      setDone(to === null ? "Every design is kept now." : "Saved.");
    });

  return (
    <Panel title="How long designs are kept">
      <form
        className="workspace-form"
        onSubmit={(event) => {
          event.preventDefault();
          setDone("");
          const asked = Number(days);
          void run(async () => {
            setAsking({ days: asked, due: (await api.retention(asked)).due });
          });
        }}
      >
        <p>
          {now.days === null
            ? "Every design is kept for good."
            : `A design's words and files are deleted after ${now.days.toLocaleString("en-AU")} days.`}{" "}
          With a limit, the days count from its decision, or from when it was sent in if it has
          none. A design that&apos;s still being reviewed is never deleted.
        </p>
        <p className="muted small">
          What stays: the signed record, its findings and the words they quote, and a fingerprint of
          the design. A signed evidence pack never changes, so it still holds the design it was
          signed on. Backups you&apos;ve already made keep theirs too.
        </p>
        <Field
          label="Delete after, in days"
          hint={`From ${String(now.least)} to ${now.most.toLocaleString("en-AU")} days.`}
        >
          <Input
            type="number"
            inputMode="numeric"
            required
            min={now.least}
            max={now.most}
            step={1}
            value={days}
            onChange={(event) => {
              setDays(event.target.value);
              setDone("");
            }}
          />
        </Field>
        {error && !asking && <ErrorNotice>{error}</ErrorNotice>}
        <div className="actions">
          <Button
            type="submit"
            variant="secondary"
            disabled={busy || !days || Number(days) === now.days}
          >
            Save
          </Button>
          {now.days !== null && (
            <LinkButton disabled={busy} onClick={() => void save(null)}>
              Keep every design
            </LinkButton>
          )}
          <span className="muted small" role="status">
            {done}
          </span>
        </div>
      </form>
      {asking && (
        <Dialog
          title={`Delete designs after ${asking.days.toLocaleString("en-AU")} days?`}
          onClose={() => {
            setAsking(null);
          }}
          actions={
            <>
              <Button disabled={busy} onClick={() => void save(asking.days)}>
                {asking.due > 0 ? `Delete ${versions(asking.due)}` : "Save"}
              </Button>
              <Button
                variant="secondary"
                data-autofocus
                onClick={() => {
                  setAsking(null);
                }}
              >
                Cancel
              </Button>
            </>
          }
        >
          <p>
            {asking.due > 0
              ? `${versions(asking.due)} of your designs ${asking.due === 1 ? "is" : "are"} older than that now. The words and files go within a day.`
              : "No design is older than that now. arch-desk checks once a day from here on."}
          </p>
          <p>Nobody can bring them back.</p>
          {error && <ErrorNotice>{error}</ErrorNotice>}
        </Dialog>
      )}
    </Panel>
  );
}

import { useFocusHeading } from "@arcvault/web-core/useFocusHeading";
import { LoaderCircle } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState, type SubmitEvent } from "react";
import { ApiError, type Api, type Customers, type DeskModule, type FlagChange } from "../api";
import { featureLabel } from "../sides";

interface Pending {
  orgId: string;
  orgName: string;
  feature: string;
  on: boolean;
}

const when = new Intl.DateTimeFormat("en-AU", {
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
});

const problem = (caught: unknown) =>
  caught instanceof ApiError ? caught.message : "Something went wrong.";

/** Every customer and its modules. Switching one on or off asks why, and goes in the log. */
export function CustomersPage({ api }: { api: Api }) {
  const heading = useFocusHeading();
  const ids = useId();
  const [data, setData] = useState<Customers | null>(null);
  const [changes, setChanges] = useState<FlagChange[]>([]);
  const [modules, setModules] = useState<DeskModule[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [reason, setReason] = useState("");
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [refocus, setRefocus] = useState(0);
  const reasonField = useRef<HTMLTextAreaElement>(null);
  const lastSwitch = useRef<HTMLButtonElement | null>(null);

  const load = useCallback(async () => {
    const [customers, log] = await Promise.all([api.customers(), api.changes()]);
    setData(customers);
    setChanges(log);
  }, [api]);

  useEffect(() => {
    let live = true;
    Promise.all([api.customers(), api.changes(), api.modules()]).then(
      ([customers, log, catalogue]) => {
        if (!live) return;
        setData(customers);
        setChanges(log);
        setModules(catalogue);
      },
      (caught: unknown) => {
        if (live) setLoadError(problem(caught));
      },
    );
    return () => {
      live = false;
    };
  }, [api]);

  useEffect(() => {
    if (pending) reasonField.current?.focus();
  }, [pending]);

  // After a change is saved, focus goes back to the switch, once it's enabled again.
  useEffect(() => {
    if (refocus) lastSwitch.current?.focus();
  }, [refocus]);

  const label = (feature: string) => featureLabel(feature, modules);
  const names = new Map(data?.customers.map((each) => [each.id, each.name]));

  function ask(next: Pending, button: HTMLButtonElement) {
    lastSwitch.current = button;
    setPending(next);
    setReason("");
    setSaveError(null);
    setDone(null);
  }

  function cancel() {
    setPending(null);
    lastSwitch.current?.focus();
  }

  async function confirm(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!pending) return;
    if (reason.trim().length < 3) {
      setSaveError("Say why, in a few words.");
      return;
    }
    setSaving(true);
    setSaveError(null);
    try {
      await api.setFeature(pending.orgId, pending.feature, pending.on, reason.trim());
      await load();
      setDone(
        `${label(pending.feature)} is now ${pending.on ? "on" : "off"} for ${pending.orgName}.`,
      );
      setPending(null);
      setRefocus((count) => count + 1);
    } catch (caught) {
      setSaveError(problem(caught));
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <header className="page-head">
        <p className="eyebrow">Architect desk</p>
        <h1 ref={heading} tabIndex={-1}>
          Customers
        </h1>
        <p className="page-lede">
          Each customer and the modules switched on for them. A change shows in their console at
          once, and goes in the log with who made it and why.
        </p>
      </header>

      {loadError && (
        <p role="alert" className="field-error">
          {loadError}
        </p>
      )}
      {!data && !loadError && (
        <p role="status" className="checking">
          <LoaderCircle className="spin" size={16} strokeWidth={1.75} aria-hidden="true" />
          Loading customers…
        </p>
      )}

      {data && (
        <div className="table-card">
          <table className="table">
            <caption className="visually-hidden">Customers and their modules</caption>
            <thead>
              <tr>
                <th scope="col">Customer</th>
                {data.features.map((feature) => {
                  const module = modules.find((each) => each.id === feature);
                  return (
                    <th key={feature} scope="col">
                      {label(feature)}
                      {module?.package && (
                        <span
                          className="th-tag"
                          title={`${module.package.id} ${module.package.name}`}
                        >
                          {[module.package.id, ...module.siteModules.map((m) => m.id)].join(" · ")}
                        </span>
                      )}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {data.customers.map((customer) => (
                <tr key={customer.id}>
                  <th scope="row">{customer.name}</th>
                  {data.features.map((feature) => {
                    const on = customer.features.includes(feature);
                    const switchLabel = `${label(feature)} for ${customer.name}`;
                    return (
                      <td key={feature}>
                        <button
                          type="button"
                          role="switch"
                          className="switch"
                          aria-checked={on}
                          aria-label={switchLabel}
                          disabled={saving}
                          onClick={(event) => {
                            ask(
                              { orgId: customer.id, orgName: customer.name, feature, on: !on },
                              event.currentTarget,
                            );
                          }}
                        >
                          <span className="switch-knob" aria-hidden="true" />
                        </button>
                        <span className="switch-text" aria-hidden="true">
                          {on ? "On" : "Off"}
                        </span>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {done && (
        <p role="status" className="field-note">
          {done}
        </p>
      )}

      {pending && (
        <form className="confirm" onSubmit={(event) => void confirm(event)} noValidate>
          <h2 id={`${ids}-confirm`}>
            Turn {label(pending.feature)} {pending.on ? "on" : "off"} for {pending.orgName}?
          </h2>
          <label htmlFor={`${ids}-reason`}>Why? This goes in the log.</label>
          <textarea
            id={`${ids}-reason`}
            ref={reasonField}
            rows={2}
            maxLength={300}
            value={reason}
            aria-invalid={saveError !== null}
            aria-describedby={saveError ? `${ids}-error` : undefined}
            onChange={(event) => {
              setReason(event.target.value);
            }}
          />
          {saveError && (
            <p id={`${ids}-error`} className="field-error" role="alert">
              {saveError}
            </p>
          )}
          <div className="confirm-actions">
            <button type="submit" className="button primary" disabled={saving}>
              {saving ? "Saving…" : `Turn ${pending.on ? "on" : "off"}`}
            </button>
            <button type="button" className="button secondary" onClick={cancel}>
              Cancel
            </button>
          </div>
        </form>
      )}

      {data && (
        <section className="log" aria-labelledby={`${ids}-log`}>
          <h2 id={`${ids}-log`} className="eyebrow">
            Recent changes
          </h2>
          {changes.length === 0 ? (
            <p className="log-empty">No changes yet.</p>
          ) : (
            <ol>
              {changes.map((change) => (
                <li key={`${change.at}-${change.orgId}-${change.feature}`}>
                  <span className="log-what">
                    {change.by} turned {label(change.feature)} <b>{change.on ? "on" : "off"}</b> for{" "}
                    {names.get(change.orgId) ?? change.orgId}
                  </span>
                  <span className="log-why">{change.reason}</span>
                  <time className="log-when" dateTime={change.at}>
                    {when.format(new Date(change.at))}
                  </time>
                </li>
              ))}
            </ol>
          )}
        </section>
      )}
    </>
  );
}

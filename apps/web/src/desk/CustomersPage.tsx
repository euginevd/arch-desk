import {
  Button,
  ErrorNotice,
  Field,
  Loading,
  Notice,
  PageHeader,
  Panel,
  Switch,
  Table,
  Textarea,
} from "@arch-desk/ui";
import { useCallback, useEffect, useRef, useState, type SubmitEvent } from "react";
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
      <PageHeader
        eyebrow="Architect desk"
        title="Customers"
        line="Each customer and the modules switched on for them. A change shows in their console at once, and goes in the log with who made it and why."
      />

      {loadError && <ErrorNotice>{loadError}</ErrorNotice>}
      {!data && !loadError && <Loading>Loading customers…</Loading>}

      {data && (
        <Table label="Customers and their modules">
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
                      <Switch
                        checked={on}
                        label={switchLabel}
                        disabled={saving}
                        onClick={(event) => {
                          ask(
                            { orgId: customer.id, orgName: customer.name, feature, on: !on },
                            event.currentTarget,
                          );
                        }}
                      />
                      <span className="switch-text" aria-hidden="true">
                        {on ? "On" : "Off"}
                      </span>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </Table>
      )}

      {done && (
        <Notice tone="good" role="status">
          {done}
        </Notice>
      )}

      {pending && (
        <Panel
          title={
            <>
              Turn {label(pending.feature)} {pending.on ? "on" : "off"} for {pending.orgName}?
            </>
          }
        >
          <form className="confirm" onSubmit={(event) => void confirm(event)} noValidate>
            <Field label="Why? This goes in the log." error={saveError}>
              <Textarea
                ref={reasonField}
                rows={2}
                maxLength={300}
                value={reason}
                onChange={(event) => {
                  setReason(event.target.value);
                }}
              />
            </Field>
            <div className="actions">
              <Button type="submit" disabled={saving}>
                {saving ? "Saving…" : `Turn ${pending.on ? "on" : "off"}`}
              </Button>
              <Button variant="secondary" onClick={cancel}>
                Cancel
              </Button>
            </div>
          </form>
        </Panel>
      )}

      {data && (
        <Panel title="Recent changes">
          {changes.length === 0 ? (
            <p className="muted">No changes yet.</p>
          ) : (
            <ol className="log">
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
        </Panel>
      )}
    </>
  );
}

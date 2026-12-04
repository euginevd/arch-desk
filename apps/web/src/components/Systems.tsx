import { LoaderCircle } from "lucide-react";
import { useCallback, useEffect, useId, useState, type SubmitEvent } from "react";
import { type AiSystem, ApiError, type Api, type TestProfile } from "../api";

// AI systems and their sources: a GitHub repository and an optional test endpoint. Shared by
// the desk's Systems page (every customer, and the architect approves endpoints) and the
// console's Integrations page (one organisation; its admins make changes).

interface SystemsProps {
  api: Api;
  /** The organisation, in the console. null on the desk: every customer. */
  org: string | null;
  canEdit: boolean;
  canApprove: boolean;
  /** On the desk: the customers a system can be added for. */
  customers?: readonly { id: string; name: string }[];
}

type Editing = { id: string; kind: "repo" | "endpoint" } | null;

const day = new Intl.DateTimeFormat("en-AU", { day: "numeric", month: "short", year: "numeric" });

const problem = (caught: unknown) =>
  caught instanceof ApiError ? caught.message : "Something went wrong.";

export function Systems({ api, org, canEdit, canApprove, customers }: SystemsProps) {
  const ids = useId();
  const [list, setList] = useState<AiSystem[] | null>(null);
  const [profiles, setProfiles] = useState<TestProfile[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Editing>(null);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  /** The last change's error, and the system it was for ("add" for the add form). */
  const [error, setError] = useState<{ text: string; installUrl?: string; where: string } | null>(
    null,
  );
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [systems, known] = await Promise.all([api.listSystems(org), api.profiles()]);
    setList(systems);
    setProfiles(known);
  }, [api, org]);

  useEffect(() => {
    let live = true;
    Promise.all([api.listSystems(org), api.profiles()]).then(
      ([systems, known]) => {
        if (!live) return;
        setList(systems);
        setProfiles(known);
      },
      (caught: unknown) => {
        if (live) setLoadError(problem(caught));
      },
    );
    return () => {
      live = false;
    };
  }, [api, org]);

  /** Runs one change, then reloads the list and says what happened. */
  async function run(work: () => Promise<unknown>, done: string, where: string) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await work();
      await load();
      setEditing(null);
      setAdding(false);
      setNotice(done);
    } catch (caught) {
      setError({
        where,
        text: problem(caught),
        installUrl: caught instanceof ApiError ? caught.installUrl : undefined,
      });
    } finally {
      setBusy(false);
    }
  }

  const field = (form: HTMLFormElement, name: string) => {
    const element = form.elements.namedItem(name);
    return element instanceof HTMLInputElement ||
      element instanceof HTMLSelectElement ||
      element instanceof HTMLTextAreaElement
      ? element.value.trim()
      : "";
  };

  function addSystem(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const name = field(form, "name");
    void run(
      () =>
        api.addSystem(org, {
          ...(org === null ? { org: field(form, "org") } : {}),
          name,
          description: field(form, "description"),
        }),
      `${name} is added. Connect its repository next.`,
      "add",
    );
  }

  function connectRepo(system: AiSystem, event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const repo = field(form, "repo");
    void run(
      () => api.connectRepo(org, system.id, repo, field(form, "ref") || "main"),
      `${repo} is connected to ${system.name}.`,
      system.id,
    );
  }

  function setEndpoint(system: AiSystem, event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    void run(
      () =>
        api.setEndpoint(org, system.id, {
          baseUrl: field(form, "baseUrl"),
          profile: field(form, "profile"),
          token: field(form, "token"),
        }),
      `The endpoint for ${system.name} is saved. It waits for the architect's approval.`,
      system.id,
    );
  }

  const errorFor = (where: string) =>
    error?.where === where && (
      <p role="alert" className="field-error">
        {error.text}
        {error.installUrl && (
          <>
            {" "}
            <a href={error.installUrl} target="_blank" rel="noreferrer">
              Install the GitHub App
            </a>
            .
          </>
        )}
      </p>
    );

  return (
    <>
      {loadError && (
        <p role="alert" className="field-error">
          {loadError}
        </p>
      )}
      {!list && !loadError && (
        <p role="status" className="checking">
          <LoaderCircle className="spin" size={16} strokeWidth={1.75} aria-hidden="true" />
          Loading systems…
        </p>
      )}
      {notice && (
        <p role="status" className="field-note systems-notice">
          {notice}
        </p>
      )}

      {list && canEdit && !adding && (
        <button
          type="button"
          className="button ghost systems-add"
          onClick={() => {
            setAdding(true);
            setEditing(null);
            setError(null);
          }}
        >
          Add a system
        </button>
      )}
      {list && adding && (
        <form className="source-form add-form" onSubmit={addSystem} aria-label="Add a system">
          {org === null && (
            <label>
              Customer
              <select name="org" required>
                {customers?.map((each) => (
                  <option key={each.id} value={each.id}>
                    {each.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            Name
            <input name="name" required maxLength={100} placeholder="Ivy, the member assistant" />
          </label>
          <label className="wide">
            What it does
            <input name="description" maxLength={500} placeholder="One line on what it does" />
          </label>
          {errorFor("add")}
          <div className="confirm-actions">
            <button type="submit" className="button primary" disabled={busy}>
              {busy ? "Adding…" : "Add system"}
            </button>
            <button
              type="button"
              className="button secondary"
              onClick={() => {
                setAdding(false);
              }}
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {list?.length === 0 && <p className="log-empty">No systems yet.</p>}

      {list?.map((system) => {
        const editingRepo = editing?.id === system.id && editing.kind === "repo";
        const editingEndpoint = editing?.id === system.id && editing.kind === "endpoint";
        const open = (kind: "repo" | "endpoint") => {
          setEditing({ id: system.id, kind });
          setAdding(false);
          setError(null);
          setNotice(null);
        };
        const endpoint = system.endpoint;
        return (
          <article key={system.id} className="system-card" aria-labelledby={`${ids}-${system.id}`}>
            <header className="agent-head">
              <h2 id={`${ids}-${system.id}`}>{system.name}</h2>
              {org === null && <span className="agent-version">{system.orgName}</span>}
            </header>
            {system.description && <p className="agent-job">{system.description}</p>}

            <div className="sources">
              <div className="source">
                <dl>
                  <dt>Repository</dt>
                  <dd>
                    {system.repo ? (
                      <>
                        <span className="source-value">{system.repo.fullName}</span>
                        <span className="source-meta">
                          {system.repo.ref}, read only through the GitHub App
                        </span>
                      </>
                    ) : (
                      <span className="source-meta">Not connected</span>
                    )}
                  </dd>
                </dl>
                {canEdit && !editingRepo && (
                  <div className="source-actions">
                    <button
                      type="button"
                      className="button ghost"
                      disabled={busy}
                      onClick={() => {
                        open("repo");
                      }}
                    >
                      {system.repo ? "Change" : "Connect"}
                    </button>
                    {system.repo && (
                      <button
                        type="button"
                        className="button ghost"
                        disabled={busy}
                        onClick={() =>
                          void run(
                            () => api.removeRepo(org, system.id),
                            `The repository is disconnected from ${system.name}.`,
                            system.id,
                          )
                        }
                      >
                        Disconnect
                      </button>
                    )}
                  </div>
                )}
              </div>
              {editingRepo && (
                <form
                  className="source-form"
                  aria-label={`Connect a repository to ${system.name}`}
                  onSubmit={(event) => {
                    connectRepo(system, event);
                  }}
                >
                  <label>
                    Repository
                    <input
                      name="repo"
                      required
                      defaultValue={system.repo?.fullName ?? ""}
                      placeholder="owner/name"
                      autoComplete="off"
                      spellCheck={false}
                    />
                  </label>
                  <label>
                    Branch, tag or commit
                    <input
                      name="ref"
                      defaultValue={system.repo?.ref ?? "main"}
                      autoComplete="off"
                      spellCheck={false}
                    />
                  </label>
                  <p className="source-help wide">
                    Install the ArcVault desk GitHub App on this one repository first. It reads the
                    code and nothing else.
                  </p>
                  {errorFor(system.id)}
                  <div className="confirm-actions">
                    <button type="submit" className="button primary" disabled={busy}>
                      {busy ? "Connecting…" : "Connect"}
                    </button>
                    <button
                      type="button"
                      className="button secondary"
                      onClick={() => {
                        setEditing(null);
                      }}
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              )}

              <div className="source">
                <dl>
                  <dt>Test endpoint</dt>
                  <dd>
                    {endpoint ? (
                      <>
                        <span className="source-value">{endpoint.baseUrl}</span>
                        <span className="source-meta">
                          {endpoint.profileName ?? endpoint.profile}.{" "}
                          {endpoint.status === "approved" && endpoint.approvedAt ? (
                            <span className="source-ok">
                              Approved by {endpoint.approvedBy} on{" "}
                              {day.format(new Date(endpoint.approvedAt))}
                            </span>
                          ) : (
                            <span className="source-wait">Waiting for the architect</span>
                          )}
                        </span>
                      </>
                    ) : (
                      <span className="source-meta">
                        None: the review reads the design and code, and Test shows Not tested
                      </span>
                    )}
                  </dd>
                </dl>
                {(canEdit || canApprove) && !editingEndpoint && (
                  <div className="source-actions">
                    {canApprove && endpoint?.status === "pending" && (
                      <button
                        type="button"
                        className="button ghost approve"
                        disabled={busy}
                        onClick={() =>
                          void run(
                            () => api.approveEndpoint(system.id),
                            `The endpoint for ${system.name} is approved. Reviews can test it now.`,
                            system.id,
                          )
                        }
                      >
                        Approve
                      </button>
                    )}
                    {canEdit && (
                      <button
                        type="button"
                        className="button ghost"
                        disabled={busy}
                        onClick={() => {
                          open("endpoint");
                        }}
                      >
                        {endpoint ? "Change" : "Add"}
                      </button>
                    )}
                    {canEdit && endpoint && (
                      <button
                        type="button"
                        className="button ghost"
                        disabled={busy}
                        onClick={() =>
                          void run(
                            () => api.removeEndpoint(org, system.id),
                            `The endpoint for ${system.name} is removed.`,
                            system.id,
                          )
                        }
                      >
                        Remove
                      </button>
                    )}
                  </div>
                )}
              </div>
              {editingEndpoint && (
                <form
                  className="source-form"
                  aria-label={`Set the test endpoint for ${system.name}`}
                  onSubmit={(event) => {
                    setEndpoint(system, event);
                  }}
                >
                  <label>
                    Origin
                    <input
                      name="baseUrl"
                      required
                      defaultValue={endpoint?.baseUrl ?? ""}
                      placeholder="http://127.0.0.1:8000"
                      autoComplete="off"
                      spellCheck={false}
                    />
                  </label>
                  <label>
                    Test profile
                    <select name="profile" defaultValue={endpoint?.profile}>
                      {profiles.map((each) => (
                        <option key={each.id} value={each.id}>
                          {each.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="wide">
                    Test identity token
                    <input
                      name="token"
                      type="password"
                      required
                      autoComplete="off"
                      spellCheck={false}
                    />
                  </label>
                  <p className="source-help wide">
                    The token is sealed when it&apos;s saved and never shown again. Any change waits
                    for the architect&apos;s approval before a review can test it.
                  </p>
                  {errorFor(system.id)}
                  <div className="confirm-actions">
                    <button type="submit" className="button primary" disabled={busy}>
                      {busy ? "Saving…" : "Save endpoint"}
                    </button>
                    <button
                      type="button"
                      className="button secondary"
                      onClick={() => {
                        setEditing(null);
                      }}
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              )}
            </div>
            {!editing && errorFor(system.id)}
          </article>
        );
      })}
    </>
  );
}

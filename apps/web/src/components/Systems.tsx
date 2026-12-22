import {
  Badge,
  Button,
  EmptyState,
  ErrorNotice,
  Field,
  Input,
  Loading,
  Notice,
  Panel,
  Select,
} from "@arch-desk/ui";
import { useCallback, useEffect, useState, type SubmitEvent } from "react";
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
      <ErrorNotice>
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
      </ErrorNotice>
    );

  return (
    <>
      {loadError && <ErrorNotice>{loadError}</ErrorNotice>}
      {!list && !loadError && <Loading>Loading systems…</Loading>}
      {notice && (
        <Notice tone="good" role="status">
          {notice}
        </Notice>
      )}

      {list && canEdit && !adding && (
        <Button
          variant="secondary"
          onClick={() => {
            setAdding(true);
            setEditing(null);
            setError(null);
          }}
        >
          Add a system
        </Button>
      )}
      {list && adding && (
        <Panel title="Add a system">
          <form className="source-form" onSubmit={addSystem} aria-label="Add a system">
            {org === null && (
              <Field label="Customer">
                <Select name="org" required>
                  {customers?.map((each) => (
                    <option key={each.id} value={each.id}>
                      {each.name}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
            <Field label="Name">
              <Input name="name" required maxLength={100} placeholder="Ivy, the member assistant" />
            </Field>
            <Field label="What it does" className="wide">
              <Input name="description" maxLength={500} placeholder="One line on what it does" />
            </Field>
            {errorFor("add")}
            <div className="actions wide">
              <Button type="submit" disabled={busy}>
                {busy ? "Adding…" : "Add system"}
              </Button>
              <Button
                variant="secondary"
                onClick={() => {
                  setAdding(false);
                }}
              >
                Cancel
              </Button>
            </div>
          </form>
        </Panel>
      )}

      {list?.length === 0 && <EmptyState title="No systems yet." />}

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
          <Panel
            key={system.id}
            as="article"
            title={system.name}
            note={org === null && <Badge tone="accent">{system.orgName}</Badge>}
          >
            {system.description && <p className="muted">{system.description}</p>}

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
                  <div className="actions">
                    <Button
                      variant="secondary"
                      disabled={busy}
                      onClick={() => {
                        open("repo");
                      }}
                    >
                      {system.repo ? "Change" : "Connect"}
                    </Button>
                    {system.repo && (
                      <Button
                        variant="secondary"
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
                      </Button>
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
                  <Field label="Repository">
                    <Input
                      mono
                      name="repo"
                      required
                      defaultValue={system.repo?.fullName ?? ""}
                      placeholder="owner/name"
                      autoComplete="off"
                      spellCheck={false}
                    />
                  </Field>
                  <Field label="Branch, tag or commit">
                    <Input
                      mono
                      name="ref"
                      defaultValue={system.repo?.ref ?? "main"}
                      autoComplete="off"
                      spellCheck={false}
                    />
                  </Field>
                  <p className="field-hint wide">
                    Install the ArcVault desk GitHub App on this one repository first. It reads the
                    code and nothing else.
                  </p>
                  {errorFor(system.id)}
                  <div className="actions wide">
                    <Button type="submit" disabled={busy}>
                      {busy ? "Connecting…" : "Connect"}
                    </Button>
                    <Button
                      variant="secondary"
                      onClick={() => {
                        setEditing(null);
                      }}
                    >
                      Cancel
                    </Button>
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
                          {endpoint.profileName ?? endpoint.profile}{" "}
                          {endpoint.status === "approved" && endpoint.approvedAt ? (
                            <Badge tone="good">
                              Approved by {endpoint.approvedBy} on{" "}
                              {day.format(new Date(endpoint.approvedAt))}
                            </Badge>
                          ) : (
                            <Badge tone="warn">Waiting for the architect</Badge>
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
                  <div className="actions">
                    {canApprove && endpoint?.status === "pending" && (
                      <Button
                        variant="secondary"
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
                      </Button>
                    )}
                    {canEdit && (
                      <Button
                        variant="secondary"
                        disabled={busy}
                        onClick={() => {
                          open("endpoint");
                        }}
                      >
                        {endpoint ? "Change" : "Add"}
                      </Button>
                    )}
                    {canEdit && endpoint && (
                      <Button
                        variant="secondary"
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
                      </Button>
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
                  <Field label="Origin">
                    <Input
                      mono
                      name="baseUrl"
                      required
                      defaultValue={endpoint?.baseUrl ?? ""}
                      placeholder="http://127.0.0.1:8000"
                      autoComplete="off"
                      spellCheck={false}
                    />
                  </Field>
                  <Field label="Test profile">
                    <Select name="profile" defaultValue={endpoint?.profile}>
                      {profiles.map((each) => (
                        <option key={each.id} value={each.id}>
                          {each.name}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Test identity token" className="wide">
                    <Input
                      mono
                      name="token"
                      type="password"
                      required
                      autoComplete="off"
                      spellCheck={false}
                    />
                  </Field>
                  <p className="field-hint wide">
                    The token is sealed when it&apos;s saved and never shown again. Any change waits
                    for the architect&apos;s approval before a review can test it.
                  </p>
                  {errorFor(system.id)}
                  <div className="actions wide">
                    <Button type="submit" disabled={busy}>
                      {busy ? "Saving…" : "Save endpoint"}
                    </Button>
                    <Button
                      variant="secondary"
                      onClick={() => {
                        setEditing(null);
                      }}
                    >
                      Cancel
                    </Button>
                  </div>
                </form>
              )}
            </div>
            {!editing && errorFor(system.id)}
          </Panel>
        );
      })}
    </>
  );
}

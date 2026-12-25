import {
  Button,
  Dialog,
  ErrorNotice,
  Field,
  Input,
  LinkButton,
  Loading,
  Select,
} from "@arch-desk/ui";
import { type SubmitEvent, useState } from "react";
import { type AiSystem, ApiError, problem, type TestingApi } from "../../api";
import { useLoaded } from "../../use-loaded";
import { hostOf } from "./words";

interface ConnectDialogProps {
  api: TestingApi;
  design: string;
  system: AiSystem | null;
  onClose: () => void;
  onDone: (words: string) => Promise<void>;
}

/** What a review tests: an address to send messages to, and the repository to read. */
export function ConnectDialog({ api, design, system: was, onClose, onDone }: ConnectDialogProps) {
  const { data: profiles, error: cantLoad } = useLoaded(api.profiles);
  const [system, setSystem] = useState(was);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const { endpoint = null, repo = null } = system ?? {};

  async function run(work: (id: string) => Promise<string>) {
    setBusy(true);
    setError(null);
    try {
      let id = system?.id;
      if (!id) {
        const added = await api.addSystem(design);
        setSystem(added);
        id = added.id;
      }
      const words = await work(id);
      await onDone(words);
      onClose();
    } catch (caught) {
      setError(caught);
    } finally {
      setBusy(false);
    }
  }

  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const [baseUrl = "", profile = "", token = "", name = "", ref = ""] = [
      ...["address", "profile", "token", "repo", "ref"],
    ].map((field) => {
      const value = form.get(field);
      return typeof value === "string" ? value.trim() : "";
    });
    if (!baseUrl && !name) {
      setError(new ApiError(0, "Give an address, a repository, or both."));
      return;
    }
    // What's connected already is filled in, and a reviewer approves an address again when it's sent.
    const setsRepo = name !== "" && (name !== repo?.fullName || (ref || "main") !== repo.ref);
    const setsEndpoint =
      baseUrl !== "" &&
      (token !== "" || baseUrl !== endpoint?.baseUrl || profile !== endpoint.profile);
    if (!setsRepo && !setsEndpoint) {
      setError(new ApiError(0, "Nothing has changed yet."));
      return;
    }
    void run(async (id) => {
      if (setsRepo) setSystem(await api.connectRepo(id, name, ref || "main"));
      if (setsEndpoint) setSystem(await api.setEndpoint(id, { baseUrl, profile, token }));
      return setsEndpoint ? "Connected. A reviewer approves the address next" : "Connected";
    });
  };
  const remove = (what: "endpoint" | "repo") => {
    void run(async (id) => {
      await (what === "endpoint" ? api.removeEndpoint(id) : api.removeRepo(id));
      return "Removed";
    });
  };
  return (
    <Dialog title="Connect the system" onClose={onClose}>
      {cantLoad ? (
        <ErrorNotice>{cantLoad}</ErrorNotice>
      ) : !profiles ? (
        <Loading>Loading…</Loading>
      ) : (
        <form className="gl-connect" onSubmit={submit}>
          <fieldset>
            <legend>A test copy</legend>
            {endpoint && (
              <p className="small">
                <span className="mono">{hostOf(endpoint.baseUrl)}</span> is connected now.{" "}
                <LinkButton
                  disabled={busy}
                  aria-label="Remove the test copy"
                  onClick={() => {
                    remove("endpoint");
                  }}
                >
                  Remove
                </LinkButton>
              </p>
            )}
            <Field label="Its address" hint="Never the one people use.">
              <Input
                mono
                name="address"
                type="url"
                placeholder="https://test.example.org"
                defaultValue={endpoint?.baseUrl}
              />
            </Field>
            <div className="pair">
              <Field label="What kind of system">
                <Select name="profile" defaultValue={endpoint?.profile}>
                  {profiles.map((each) => (
                    <option key={each.id} value={each.id}>
                      {each.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field
                label="A test person's token"
                hint={endpoint ? "Give it again when you change anything here." : undefined}
              >
                <Input name="token" type="password" autoComplete="off" />
              </Field>
            </div>
          </fieldset>
          <fieldset>
            <legend>Its code</legend>
            {repo && (
              <p className="small">
                <span className="mono">{repo.fullName}</span> is connected now.{" "}
                <LinkButton
                  disabled={busy}
                  aria-label="Remove the code"
                  onClick={() => {
                    remove("repo");
                  }}
                >
                  Remove
                </LinkButton>
              </p>
            )}
            <div className="pair">
              <Field label="GitHub repository">
                <Input mono name="repo" placeholder="owner/name" defaultValue={repo?.fullName} />
              </Field>
              <Field label="Branch or tag">
                <Input mono name="ref" placeholder="main" defaultValue={repo?.ref} />
              </Field>
            </div>
          </fieldset>
          {error !== null && (
            <ErrorNotice>
              {problem(error)}
              {error instanceof ApiError && error.installUrl && (
                <>
                  {" "}
                  <a href={error.installUrl} target="_blank" rel="noreferrer">
                    Install it
                  </a>
                </>
              )}
            </ErrorNotice>
          )}
          <span className="actions">
            <Button type="submit" disabled={busy}>
              Connect
            </Button>
            <Button variant="secondary" onClick={onClose}>
              Cancel
            </Button>
          </span>
        </form>
      )}
    </Dialog>
  );
}

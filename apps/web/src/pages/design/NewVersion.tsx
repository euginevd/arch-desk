import { Button, Dialog, ErrorNotice, Field, Input, Select } from "@arch-desk/ui";
import { type SubmitEvent, useState } from "react";
import type { ReviewApi, ReviewedDesign } from "../../api";
import { useChange } from "../../use-loaded";
import { list, PART } from "./words";

/** What the server can read, from packages/checks. */
const TYPES = [".md", ".txt", ".docx", ".mmd", ".drawio", ".svg"];

interface NewVersionProps {
  api: ReviewApi;
  page: ReviewedDesign;
  onClose: () => void;
  onDone: (says: string) => Promise<void>;
}

/** Sends in the design's next version, from files or from its repo. */
export function NewVersion({ api, page, onClose, onDone }: NewVersionProps) {
  const { source } = page;
  const [repo, setRepo] = useState(source.kind === "repo");
  const change = useChange();
  const next = String(page.version + 1);

  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const said = (name: string) => {
      const value = form.get(name);
      return typeof value === "string" ? value.trim() : "";
    };
    const stage = said("stage") as ReviewedDesign["stage"];
    const files = form.getAll("files").filter((each) => each instanceof File && each.name !== "");
    void change.run(async () => {
      const [branch, path] = [said("branch"), said("path")];
      const got = await api.newVersion(
        page.id,
        repo
          ? { stage, repo: said("repo"), ...(branch && { branch }), ...(path && { path }) }
          : { stage, files: files as File[] },
      );
      await onDone(
        got.missing.length
          ? `Version ${String(got.version)} is in, but it needs its ${list(got.missing.map((part) => PART[part]))}`
          : `Version ${String(got.version)} is in`,
      );
    });
  };
  return (
    <Dialog title={`Submit version ${next}`} onClose={onClose}>
      <p>
        It starts again at intake. The agents check what you marked as fixed, and this version stays
        on file.
      </p>
      <form className="version-form" aria-label={`Version ${next}`} onSubmit={submit}>
        <fieldset className="choices">
          <legend>Where is it?</legend>
          {[false, true].map((each) => (
            <label key={String(each)}>
              <input
                type="radio"
                name="from"
                checked={repo === each}
                onChange={() => {
                  setRepo(each);
                }}
              />
              {each ? "In a GitHub repo" : "In files"}
            </label>
          ))}
        </fieldset>
        {repo ? (
          <>
            <Field label="Repo" hint="Its owner and name, such as acme/claims.">
              <Input
                key="repo"
                name="repo"
                mono
                required
                defaultValue={source.kind === "repo" ? source.repo : ""}
              />
            </Field>
            <div className="pair">
              <Field label="Branch">
                <Input name="branch" mono defaultValue="main" />
              </Field>
              <Field label="Folder or file (optional)">
                <Input name="path" mono maxLength={300} />
              </Field>
            </div>
          </>
        ) : (
          <Field
            label="Files"
            hint={`The whole design, not only what changed: ${TYPES.join(", ")}.`}
          >
            <Input
              key="files"
              name="files"
              type="file"
              accept={TYPES.join(",")}
              multiple
              required
            />
          </Field>
        )}
        <Field label="Where the project is up to">
          <Select name="stage" defaultValue={page.stage}>
            <option value="idea">An idea</option>
            <option value="design">Being designed</option>
            <option value="build">Being built</option>
          </Select>
        </Field>
        {change.error && <ErrorNotice>{change.error}</ErrorNotice>}
        <div className="actions">
          <Button type="submit" disabled={change.busy}>
            {change.busy ? "Submitting…" : `Submit version ${next}`}
          </Button>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

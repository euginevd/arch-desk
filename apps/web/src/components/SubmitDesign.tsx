import {
  Button,
  ButtonLink,
  Dialog,
  ErrorNotice,
  Field,
  Input,
  Notice,
  Select,
  TabPanel,
  Tabs,
} from "@arch-desk/ui";
import { useId, useState } from "react";
import type { DesignsApi, DesignSource, Me, Received } from "../api";
import { href } from "../route";
import { useChange } from "../use-loaded";
import "./SubmitDesign.css";

/** What the server can read, and the most it takes (packages/checks, read-file.ts). It checks too. */
const TYPES = ".md,.txt,.docx,.mmd,.drawio,.svg";
const MAX_FILES = 20;
const MAX_BYTES = 10_000_000;
const REPO = /^(https:\/\/github\.com\/)?[\w-]+\/[\w.-]+\/?$/;

type From = "files" | "repo";
const FROM = [
  { id: "files", label: "From files" },
  { id: "repo", label: "From a GitHub repo" },
] as const;

interface SubmitDesignProps {
  api: Pick<DesignsApi, "submit" | "newVersion">;
  me: Pick<Me, "teams">;
  /** Sends this design's next version. Without it, it's a new design. */
  design?: { id: string; name: string } | undefined;
  /** Where to start: files that were dropped in, or a repo. */
  from?: From | undefined;
  files?: readonly File[] | undefined;
  /** It's in. The dialog stays open to say what happens next, so load the page again here. */
  onSent?: ((received: Received) => void) | undefined;
  onClose: () => void;
}

/** Sends in a new design, or the next version of one, and says what happens next. */
export function SubmitDesign(props: SubmitDesignProps) {
  const { api, me, design, onSent, onClose } = props;
  const form = useId();
  const [name, setName] = useState("");
  const [team, setTeam] = useState(me.teams.length === 1 ? (me.teams[0]?.id ?? "") : "");
  const [aiSystem, setAiSystem] = useState(false);
  const [from, setFrom] = useState<From>(props.from ?? "files");
  const [files, setFiles] = useState<readonly File[]>(props.files ?? []);
  const [repo, setRepo] = useState("");
  const [branch, setBranch] = useState("main");
  const [path, setPath] = useState("");
  const [received, setReceived] = useState<Received | null>(null);
  const { busy, error, run, setError } = useChange();

  /** What's wrong before anything is sent, or null. */
  function notYet(): string | null {
    if (from === "repo") return REPO.test(repo.trim()) ? null : "Give the repo as owner/name.";
    if (!files.length) return "Add at least one file.";
    if (files.length > MAX_FILES) return `Send ${String(MAX_FILES)} files at most.`;
    if (files.reduce((all, file) => all + file.size, 0) > MAX_BYTES) {
      return "That's too big. Send 10 MB at most.";
    }
    return null;
  }

  async function send() {
    const wrong = notYet();
    setError(wrong);
    if (wrong) return;
    const source: DesignSource =
      from === "files"
        ? { files }
        : {
            repo: repo.trim(),
            branch: branch.trim() || "main",
            ...(path.trim() && { path: path.trim() }),
          };
    await run(async () => {
      const answer = design
        ? await api.newVersion(design.id, source)
        : await api.submit({ name: name.trim(), team, aiSystem }, source);
      setReceived(answer);
      onSent?.(answer);
    });
  }

  if (received) {
    return <Sent received={received} isNew={!design} onClose={onClose} />;
  }
  const title = design ? `Send a new version of ${design.name}` : "Send in a design";
  if (!design && !me.teams.length) {
    return (
      <Dialog title={title} onClose={onClose} actions={<Button onClick={onClose}>Close</Button>}>
        <p>You're not on a project team yet. Ask an administrator to add you to one.</p>
      </Dialog>
    );
  }
  return (
    <Dialog
      title={title}
      onClose={onClose}
      actions={
        <>
          <Button type="submit" form={form} disabled={busy}>
            {busy ? "Sending…" : design ? "Send the new version" : "Send it in"}
          </Button>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
        </>
      }
    >
      <p>
        A review needs four things: a summary, a diagram, what data it handles and the systems it
        touches.
      </p>
      <form
        id={form}
        className="submit-form"
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
      >
        {!design && (
          <>
            <Field label="Name">
              <Input
                data-autofocus
                required
                maxLength={300}
                value={name}
                onChange={(event) => {
                  setName(event.target.value);
                }}
              />
            </Field>
            {me.teams.length > 1 && (
              <Field label="Project team">
                <Select
                  required
                  value={team}
                  onChange={(event) => {
                    setTeam(event.target.value);
                  }}
                >
                  <option value="">Pick a team</option>
                  {me.teams.map((each) => (
                    <option key={each.id} value={each.id}>
                      {each.name}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
            <label className="submit-check">
              <input
                type="checkbox"
                checked={aiSystem}
                onChange={(event) => {
                  setAiSystem(event.target.checked);
                }}
              />
              <span>
                It's an AI system
                <small>It gets go-live testing after its design is signed.</small>
              </span>
            </label>
          </>
        )}
        <div className="submit-source">
          <Tabs
            label="Where the design is"
            tabs={FROM}
            current={from}
            onChange={(next) => {
              setFrom(next);
              setError(null);
            }}
          />
          <TabPanel id={from}>
            {from === "files" ? (
              <>
                <Field
                  label="Files"
                  hint="Word, Markdown or text. Diagrams as Mermaid, draw.io or SVG."
                >
                  <Input
                    type="file"
                    multiple
                    accept={TYPES}
                    onChange={(event) => {
                      setFiles([...(event.target.files ?? [])]);
                    }}
                  />
                </Field>
                {files.length > 0 && (
                  <p className="submit-files">{files.map((file) => file.name).join(", ")}</p>
                )}
              </>
            ) : (
              <>
                <Field label="Repo" hint="arch-desk only reads it.">
                  <Input
                    mono
                    placeholder="owner/name"
                    value={repo}
                    onChange={(event) => {
                      setRepo(event.target.value);
                    }}
                  />
                </Field>
                <div className="submit-pair">
                  <Field label="Branch">
                    <Input
                      mono
                      value={branch}
                      onChange={(event) => {
                        setBranch(event.target.value);
                      }}
                    />
                  </Field>
                  <Field label="Folder or file (optional)">
                    <Input
                      mono
                      placeholder="docs"
                      value={path}
                      onChange={(event) => {
                        setPath(event.target.value);
                      }}
                    />
                  </Field>
                </div>
              </>
            )}
          </TabPanel>
        </div>
        {error && <ErrorNotice>{error}</ErrorNotice>}
      </form>
    </Dialog>
  );
}

/** What happens next: the architects start, or there's something to add first. */
function Sent({
  received,
  isNew,
  onClose,
}: {
  received: Received;
  isNew: boolean;
  onClose: () => void;
}) {
  const { id, version, missing, add, waiting } = received;
  return (
    <Dialog
      title={missing.length ? "It's saved, with something to add" : "Your design is in"}
      onClose={onClose}
      actions={
        <>
          {isNew && (
            <ButtonLink href={href("designs", id)} data-autofocus onClick={onClose}>
              Open the design
            </ButtonLink>
          )}
          {isNew ? (
            <ButtonLink variant="secondary" href={href("designs")} onClick={onClose}>
              See the board
            </ButtonLink>
          ) : (
            <Button data-autofocus onClick={onClose}>
              Close
            </Button>
          )}
        </>
      }
    >
      {missing.length ? (
        <>
          <p>
            It's {id}, version {version}. The review can't start until a new version has:
          </p>
          <ul className="submit-add">
            {add.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </>
      ) : (
        <>
          <p>
            It's {id}, version {version}.
            {!waiting && " The architects review it next, and its card moves as they work."}
          </p>
          {waiting && <Notice>{waiting}</Notice>}
        </>
      )}
    </Dialog>
  );
}

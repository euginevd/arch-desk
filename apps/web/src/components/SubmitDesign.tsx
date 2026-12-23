import {
  Button,
  ButtonLink,
  Dialog,
  ErrorNotice,
  Field,
  IconButton,
  Input,
  Notice,
  Select,
  TabPanel,
  Tabs,
} from "@arch-desk/ui";
import { Check, CloudUpload, FileText, Mail, PenLine, ScanSearch, X } from "lucide-react";
import { type DragEvent, type ReactNode, useId, useState } from "react";
import type { DesignsApi, DesignSource, Me, Received } from "../api";
import { href } from "../route";
import { useChange } from "../use-loaded";
import { AgentIcon } from "./AgentIcon";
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

/** A file's name as a design's: "claim-photo-reader.md" is "Claim photo reader". */
function nameFrom(file: File | undefined): string {
  const words = (file?.name ?? "")
    .replace(/\.[^.]*$/, "")
    .replace(/[-_\s]+/g, " ")
    .trim();
  return /^(|design|readme|summary|diagram|index|document)$/i.test(words)
    ? ""
    : words.charAt(0).toUpperCase() + words.slice(1);
}

interface SubmitDesignProps {
  api: Pick<DesignsApi, "submit">;
  me: Pick<Me, "teams">;
  /** Where to start: files that were dropped in, or a repo. */
  from?: From | undefined;
  files?: readonly File[] | undefined;
  /** It's in. The dialog stays open to say what happens next, so load the page again here. */
  onSent?: ((received: Received) => void) | undefined;
  onClose: () => void;
}

/** Sends in a new design, and says what happens next. */
export function SubmitDesign(props: SubmitDesignProps) {
  const { api, me, onSent, onClose } = props;
  const form = useId();
  const [name, setName] = useState(() => nameFrom(props.files?.[0]));
  const [team, setTeam] = useState(me.teams.length === 1 ? (me.teams[0]?.id ?? "") : "");
  const [aiSystem, setAiSystem] = useState(false);
  const [from, setFrom] = useState<From>(props.from ?? "files");
  const [files, setFiles] = useState<readonly File[]>(props.files ?? []);
  const [repo, setRepo] = useState("");
  const [branch, setBranch] = useState("main");
  const [path, setPath] = useState("");
  const [over, setOver] = useState(false);
  const [received, setReceived] = useState<Received | null>(null);
  const { busy, error, run, setError } = useChange();

  /** Adds to what's there. One with the same name takes its place. */
  function add(more: readonly File[]) {
    setOver(false);
    if (!more.length) return;
    const names = new Set(more.map((file) => file.name));
    setFiles((now) => [...now.filter((file) => !names.has(file.name)), ...more]);
    setName((now) => now || nameFrom(more[0]));
    setError(null);
  }
  const drag = (event: DragEvent, on: boolean) => {
    event.preventDefault();
    setOver(on);
  };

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
      const answer = await api.submit({ name: name.trim(), team, aiSystem }, source);
      setReceived(answer);
      onSent?.(answer);
    });
  }

  if (received) {
    return <Sent received={received} onClose={onClose} />;
  }
  const title = "New request";
  if (!me.teams.length) {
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
            {busy ? "Sending…" : "Send it in"}
          </Button>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
        </>
      }
    >
      <form
        id={form}
        className="submit-form"
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
      >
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
                {/* The whole box is the file button's label, so a click or a drop anywhere works. */}
                {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions */}
                <label
                  className={over ? "submit-drop over" : "submit-drop"}
                  onDragOver={(event) => {
                    drag(event, true);
                  }}
                  onDragLeave={(event) => {
                    drag(event, false);
                  }}
                  onDrop={(event) => {
                    event.preventDefault();
                    add([...event.dataTransfer.files]);
                  }}
                >
                  <input
                    className="visually-hidden"
                    type="file"
                    multiple
                    accept={TYPES}
                    aria-label="Files"
                    aria-describedby={`${form}-types`}
                    onChange={(event) => {
                      add([...(event.target.files ?? [])]);
                      // So the same file can be picked again after it's taken out.
                      event.target.value = "";
                    }}
                  />
                  <CloudUpload size={26} strokeWidth={1.5} aria-hidden="true" />
                  <b>Drop files here, or browse</b>
                  <small id={`${form}-types`}>
                    Word, Markdown or text. Diagrams as Mermaid, draw.io or SVG.
                  </small>
                </label>
                {files.length > 0 && (
                  <ul className="submit-files" aria-label="Files to send">
                    {files.map((file) => (
                      <li key={file.name}>
                        <FileText size={16} strokeWidth={1.75} aria-hidden="true" />
                        <span>{file.name}</span>
                        <IconButton
                          label={`Take out ${file.name}`}
                          onClick={() => {
                            setFiles((now) => now.filter((each) => each !== file));
                          }}
                        >
                          <X size={15} strokeWidth={1.75} aria-hidden="true" />
                        </IconButton>
                      </li>
                    ))}
                  </ul>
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
        <Field label="Name">
          <Input
            data-autofocus
            required
            maxLength={300}
            placeholder="Claim photo reader"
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
          It's an AI system
        </label>
        <p className="submit-needs">
          A review needs a summary, a diagram, the data it handles and the systems it touches.
        </p>
        {error && <ErrorNotice>{error}</ErrorNotice>}
      </form>
    </Dialog>
  );
}

const AGENTS = [
  "chief-architect",
  "enterprise-architect",
  "domain-architect",
  "solution-architect",
  "security-architect",
];

/** What happens next: the architects start, or there's something to add first. */
function Sent({ received, onClose }: { received: Received; onClose: () => void }) {
  const { id, version, missing, add, waiting } = received;
  const actions = (
    <>
      <ButtonLink href={href("requests", id)} data-autofocus onClick={onClose}>
        Open the design
      </ButtonLink>
      <Button variant="secondary" onClick={onClose}>
        Done
      </Button>
    </>
  );
  if (missing.length) {
    return (
      <Dialog title="It's saved, with something to add" onClose={onClose} actions={actions}>
        <p>
          It's {id}, version {version}. The review can't start until a new version has:
        </p>
        <ul className="submit-add">
          {add.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </Dialog>
    );
  }
  return (
    <Dialog title="Your design is in" onClose={onClose} actions={actions}>
      <p>Here's what happens next.</p>
      {waiting && <Notice>{waiting}</Notice>}
      <ol className="submit-next">
        <Next icon={<Check size={16} strokeWidth={2.5} />} done title={`It's in, as ${id}`}>
          It has everything a review needs.
        </Next>
        <Next
          icon={<ScanSearch size={16} strokeWidth={1.75} />}
          agents
          title="Five AI architects read it"
        >
          They check it against your organisation's rules.
        </Next>
        <Next icon={<PenLine size={16} strokeWidth={1.75} />} title="A named architect decides">
          A person signs it, or sends it back with the reasons.
        </Next>
        <Next icon={<Mail size={16} strokeWidth={1.75} />} title="You hear in Messages">
          Nothing to do until then.
        </Next>
      </ol>
    </Dialog>
  );
}

function Next({
  icon,
  title,
  done,
  agents,
  children,
}: {
  icon: ReactNode;
  title: string;
  done?: boolean;
  /** Shows who they are. */
  agents?: boolean;
  children: ReactNode;
}) {
  return (
    <li className={done ? "done" : undefined}>
      <span className="submit-dot" aria-hidden="true">
        {icon}
      </span>
      <span>
        <b>{title}</b>
        <small>{children}</small>
        {agents && (
          <span className="submit-agents" aria-hidden="true">
            {AGENTS.map((agent) => (
              <AgentIcon key={agent} agent={agent} />
            ))}
          </span>
        )}
      </span>
    </li>
  );
}

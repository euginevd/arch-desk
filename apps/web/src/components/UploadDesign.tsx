import { AssistantMark, Button, ButtonLink, Dialog, ErrorNotice } from "@arch-desk/ui";
import { CloudUpload } from "lucide-react";
import {
  type DragEvent,
  type ReactNode,
  useEffect,
  useEffectEvent,
  useId,
  useRef,
  useState,
} from "react";
import type { Draft, DraftRow, DraftsApi } from "../api";
import { href } from "../route";
import { useChange } from "../use-loaded";
import { day } from "../when";
import "./UploadDesign.css";

/** What the server can read, and the most it takes (packages/checks, read-file.ts). It checks too. */
const DESIGN = ".pdf,.docx,.md,.txt";
const MAX_FILES = 20;
const MAX_BYTES = 10_000_000;

/** A file's name as a design's: "SD claim-photo-reader v2.docx" is "Claim photo reader". */
export function nameFrom(file: File | undefined): string {
  const words = (file?.name ?? "")
    .replace(/\.[^.]*$/, "")
    .replace(/[-_\s]+/g, " ")
    .replace(/^(sd|sad|solution design|solution architecture)( document)?\b/i, "")
    .replace(/\b(hld|sad|v\d+(\.\d+)*|final|draft|copy)$/i, "")
    .trim();
  return /^(|design|readme|summary|diagram|index|document|template)$/i.test(words)
    ? ""
    : words.charAt(0).toUpperCase() + words.slice(1);
}

interface UploadDesignProps {
  api: Pick<DraftsApi, "start" | "list">;
  /** Files that were dropped in. The first one is the solution design. */
  files?: readonly File[] | undefined;
  /** The design it's the next version of. */
  design?: { id: string; version: number } | undefined;
  onClose: () => void;
}

/** Takes the solution design, and checks it straight away. Supporting documents come after. */
export function UploadDesign({ api, files = [], design, onClose }: UploadDesignProps) {
  const [main, setMain] = useState<File | null>(null);
  const { busy, error, run, setError } = useChange();
  /** A draft they already have with this name, and what they just picked. */
  const [same, setSame] = useState<{ draft: DraftRow; files: readonly File[] } | null>(null);

  /** Anything dropped in with the design goes with it. */
  async function check([first, ...others]: readonly File[], anew = false) {
    if (!first || busy) return;
    const all = [first, ...others.filter((file) => file.name !== first.name)];
    setMain(first);
    if (all.length > MAX_FILES) {
      setError(`Send ${String(MAX_FILES)} files at most.`);
      return;
    }
    if (all.reduce((sum, file) => sum + file.size, 0) > MAX_BYTES) {
      setError("That's too big. Send 10 MB at most.");
      return;
    }
    await run(async () => {
      const name = nameFrom(first);
      if (!design && !anew && name) {
        const draft = (await api.list()).find(
          (each) => !each.of && !each.by && each.name.toLowerCase() === name.toLowerCase(),
        );
        if (draft) {
          setSame({ draft, files: all });
          return;
        }
      }
      const draft: Draft = await api.start({
        files: all,
        ...(design ? { design: design.id } : { name }),
      });
      window.location.assign(href("requester", "draft", draft.id));
    });
  }
  // What was dropped on the page is checked as soon as this opens, once.
  const dropped = useRef(files);
  const start = useEffectEvent(() => {
    const now = dropped.current;
    dropped.current = [];
    void check(now);
  });
  useEffect(() => {
    start();
  }, []);
  const checking = !!main && !error && !same;
  return (
    <Dialog
      title={design ? `Upload version ${String(design.version + 1)}` : "Upload solution design"}
      onClose={onClose}
      actions={
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
      }
    >
      <div className="submit-form">
        {same ? (
          <div className="upload-same" role="status">
            <b>You already have a draft called {same.draft.name}</b>
            <p>It was last changed {day(same.draft.at)}. Carry on with it, or start another.</p>
            <span>
              <ButtonLink href={href("requester", "draft", same.draft.id)}>
                Open that draft
              </ButtonLink>
              <Button
                variant="secondary"
                onClick={() => {
                  setSame(null);
                  void check(same.files, true);
                }}
              >
                Start a new one from this file
              </Button>
            </span>
          </div>
        ) : checking ? (
          <div className="upload-checking" role="status">
            <AssistantMark size={26} working />
            <b>Checking {main.name}</b>
            <small>Against the template, for what's missing. It opens in a moment.</small>
          </div>
        ) : (
          <Drop
            label="Solution design"
            accept={DESIGN}
            onFiles={(all) => {
              void check(all);
            }}
          >
            <CloudUpload size={26} strokeWidth={1.5} aria-hidden="true" />
            <b>Drop your solution design here, or browse</b>
            <small>PDF, Word or Markdown. The check starts by itself.</small>
          </Drop>
        )}
        {error && <ErrorNotice>{error}</ErrorNotice>}
        <p className="submit-needs">
          You can add supporting documents next. Passwords and personal details are looked for
          first, before the AI reads anything.
        </p>
      </div>
    </Dialog>
  );
}

/** A box that's all file button: a click or a drop anywhere on it works. */
function Drop({
  label,
  accept,
  onFiles,
  children,
}: {
  label: string;
  accept: string;
  onFiles: (files: readonly File[]) => void;
  children: ReactNode;
}) {
  const id = useId();
  const [over, setOver] = useState(false);
  const drag = (event: DragEvent, on: boolean) => {
    event.preventDefault();
    setOver(on);
  };
  return (
    // Dropping is a shortcut. The keyboard has the file button inside.
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <label
      htmlFor={id}
      className={`submit-drop${over ? " over" : ""}`}
      onDragOver={(event) => {
        drag(event, true);
      }}
      onDragLeave={(event) => {
        drag(event, false);
      }}
      onDrop={(event) => {
        drag(event, false);
        onFiles([...event.dataTransfer.files]);
      }}
    >
      <input
        id={id}
        className="visually-hidden"
        type="file"
        aria-label={label}
        accept={accept}
        onChange={(event) => {
          onFiles([...(event.target.files ?? [])]);
          // So the same file can be picked again after it's taken out.
          event.target.value = "";
        }}
      />
      {children}
    </label>
  );
}

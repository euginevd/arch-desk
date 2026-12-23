import { Button, Dialog, ErrorNotice, IconButton } from "@arch-desk/ui";
import { CloudUpload, FileText, Paperclip, X } from "lucide-react";
import { type DragEvent, type ReactNode, useId, useState } from "react";
import type { Draft, DraftsApi } from "../api";
import { href } from "../route";
import { useChange } from "../use-loaded";
import "./UploadDesign.css";

/** What the server can read, and the most it takes (packages/checks, read-file.ts). It checks too. */
const DESIGN = ".pdf,.docx,.md,.txt";
const SUPPORTING = `${DESIGN},.mmd,.drawio,.svg,.png,.jpg,.jpeg`;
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
  api: Pick<DraftsApi, "start">;
  /** Files that were dropped in. The first one is the solution design. */
  files?: readonly File[] | undefined;
  /** The design it's the next version of. */
  design?: { id: string; version: number } | undefined;
  onClose: () => void;
}

/** Takes the solution design and anything that supports it, and opens the page that checks it. */
export function UploadDesign({ api, files = [], design, onClose }: UploadDesignProps) {
  const [main, setMain] = useState<File | null>(files[0] ?? null);
  const [others, setOthers] = useState<readonly File[]>(files.slice(1));
  const { busy, error, run, setError } = useChange();

  function add(more: readonly File[]) {
    const names = new Set(more.map((file) => file.name));
    setOthers((now) => [...now.filter((file) => !names.has(file.name)), ...more]);
    setError(null);
  }
  async function check() {
    if (!main) return;
    const all = [main, ...others.filter((file) => file.name !== main.name)];
    if (all.length > MAX_FILES) {
      setError(`Send ${String(MAX_FILES)} files at most.`);
      return;
    }
    if (all.reduce((sum, file) => sum + file.size, 0) > MAX_BYTES) {
      setError("That's too big. Send 10 MB at most.");
      return;
    }
    await run(async () => {
      const draft: Draft = await api.start({
        files: all,
        ...(design ? { design: design.id } : { name: nameFrom(main) }),
      });
      window.location.assign(href("requester", "draft", draft.id));
    });
  }
  return (
    <Dialog
      title={design ? `Upload version ${String(design.version + 1)}` : "Upload solution design"}
      onClose={onClose}
      actions={
        <>
          <Button disabled={busy || !main} onClick={() => void check()}>
            {busy ? "Checking…" : "Check it"}
          </Button>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
        </>
      }
    >
      <div className="submit-form">
        {main ? (
          <ul className="submit-files upload-main" aria-label="Solution design">
            <Row
              file={main}
              onTake={() => {
                setMain(null);
                setError(null);
              }}
            />
          </ul>
        ) : (
          <Drop
            label="Solution design"
            accept={DESIGN}
            onFiles={([first, ...rest]) => {
              if (first) setMain(first);
              add(rest);
            }}
          >
            <CloudUpload size={26} strokeWidth={1.5} aria-hidden="true" />
            <b>Drop your solution design here, or browse</b>
            <small>One file: PDF, Word or Markdown</small>
          </Drop>
        )}
        <div className="upload-more">
          <Drop label="Supporting documents" accept={SUPPORTING} many quiet onFiles={add}>
            <Paperclip size={16} strokeWidth={1.75} aria-hidden="true" />
            <span>
              Add supporting documents{" "}
              <small>Optional, such as a diagram or a privacy assessment</small>
            </span>
          </Drop>
          {others.length > 0 && (
            <ul className="submit-files" aria-label="Supporting documents to send">
              {others.map((file) => (
                <Row
                  key={file.name}
                  file={file}
                  onTake={() => {
                    setOthers((now) => now.filter((each) => each !== file));
                  }}
                />
              ))}
            </ul>
          )}
        </div>
        <p className="submit-needs">
          We check it against the template and show you only what's missing. Passwords and personal
          details are looked for first, before the AI reads anything.
        </p>
        {error && <ErrorNotice>{error}</ErrorNotice>}
      </div>
    </Dialog>
  );
}

function Row({ file, onTake }: { file: File; onTake: () => void }) {
  return (
    <li>
      <FileText size={16} strokeWidth={1.75} aria-hidden="true" />
      <span>{file.name}</span>
      <IconButton label={`Take out ${file.name}`} onClick={onTake}>
        <X size={15} strokeWidth={1.75} aria-hidden="true" />
      </IconButton>
    </li>
  );
}

/** A box that's all file button: a click or a drop anywhere on it works. */
function Drop({
  label,
  accept,
  many = false,
  quiet = false,
  onFiles,
  children,
}: {
  label: string;
  accept: string;
  many?: boolean;
  quiet?: boolean;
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
      className={`submit-drop${over ? " over" : ""}${quiet ? " quiet" : ""}`}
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
        multiple={many}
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

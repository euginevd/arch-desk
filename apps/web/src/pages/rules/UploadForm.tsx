import { Button, ErrorNotice, IconButton } from "@arch-desk/ui";
import { CloudUpload, FileArchive, FileText, Folder, X } from "lucide-react";
import { type DragEvent, useId, useState } from "react";
import type { Upload } from "../../api";
import { useChange } from "../../use-loaded";
import { count } from "./words";
import "../../components/UploadDesign.css";

/** The server's own limit for one upload (apps/api/src/rules-upload.ts). */
const MOST_BYTES = 10 * 1024 * 1024;
/** What can be a standard, or hold some. Anything else in a folder stays on this computer. */
const USED = /\.(md|zip)$/i;

/** What was picked, a line each: a file, a zip, or a folder with everything in it. */
interface Picked {
  name: string;
  kind: "file" | "zip" | "folder";
  files: Upload[];
}

function grouped(files: readonly Upload[]): Picked[] {
  const found = new Map<string, Picked>();
  for (const each of files) {
    const [top = "", ...rest] = each.path.split("/");
    const kind = rest.length ? "folder" : /\.zip$/i.test(top) ? "zip" : "file";
    const at = `${kind} ${top}`;
    const group = found.get(at) ?? { name: top, kind, files: [] };
    group.files.push(each);
    found.set(at, group);
  }
  return [...found.values()];
}

/** Everything in a folder that was dropped, a level at a time. The browser hands over 100 at once. */
async function inside(entry: FileSystemEntry, path = entry.name): Promise<Upload[]> {
  if (entry.isFile) {
    const file = await new Promise<File>((resolve, reject) => {
      (entry as FileSystemFileEntry).file(resolve, reject);
    });
    return [{ path, file }];
  }
  const reader = (entry as FileSystemDirectoryEntry).createReader();
  const all: Upload[] = [];
  for (;;) {
    const some = await new Promise<FileSystemEntry[]>((resolve, reject) => {
      reader.readEntries(resolve, reject);
    });
    if (!some.length) return all;
    for (const each of some) all.push(...(await inside(each, `${path}/${each.name}`)));
  }
}

const picked = (files: FileList | null): Upload[] =>
  [...(files ?? [])].map((file) => ({ path: file.webkitRelativePath || file.name, file }));

const ICON = { file: FileText, zip: FileArchive, folder: Folder };

interface UploadFormProps {
  onUpload: (files: readonly Upload[]) => Promise<void>;
  /** Null the first time: there's nothing to go back to. */
  onCancel: (() => void) | null;
}

/** Standards from this computer: files, folders and zips, in any mix. */
export function UploadForm({ onUpload, onCancel }: UploadFormProps) {
  const { busy, error, run, setError } = useChange();
  const [all, setAll] = useState<readonly Picked[]>([]);
  const [over, setOver] = useState(false);
  const [filesId, folderId, helpId] = [useId(), useId(), useId()];

  const add = (files: readonly Upload[]) => {
    const used = files.filter(({ path }) => USED.test(path));
    if (!used.length) {
      if (files.length) {
        setError("There are no standards in that. Pick Markdown files (.md), a folder or a zip.");
      }
      return;
    }
    setError(null);
    const more = grouped(used);
    // The same thing picked again takes the place of the first.
    const isNew = (old: Picked) =>
      !more.some(({ kind, name }) => kind === old.kind && name === old.name);
    setAll([...all.filter(isNew), ...more]);
  };

  const drop = (event: DragEvent) => {
    event.preventDefault();
    setOver(false);
    // Read before anything is awaited: the browser empties the list straight after.
    const entries = [...event.dataTransfer.items].flatMap(
      (item) => (item.kind === "file" && item.webkitGetAsEntry()) || [],
    );
    void run(async () => {
      add((await Promise.all(entries.map((entry) => inside(entry)))).flat());
    });
  };

  const send = () => {
    const files = all.flatMap((each) => each.files);
    if (files.reduce((sum, { file }) => sum + file.size, 0) > MOST_BYTES) {
      setError("That's too big. Send 10 MB at most.");
      return;
    }
    void run(() => onUpload(files));
  };

  return (
    <form
      className="upload-standards"
      onSubmit={(event) => {
        event.preventDefault();
        send();
      }}
    >
      {/* Dropping is a shortcut. The keyboard has the two buttons inside. */}
      {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions */}
      <div
        className={`submit-drop upload-box${over ? " over" : ""}`}
        onDragOver={(event) => {
          event.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => {
          setOver(false);
        }}
        onDrop={drop}
      >
        <CloudUpload size={26} strokeWidth={1.5} aria-hidden="true" />
        <b>
          <span className="by-drop">Drop files, folders or zips here</span>
          <span className="by-touch">Add files, folders or zips</span>
        </b>
        <small id={helpId}>
          Each standard is a Markdown file (.md). Mix as many files and folders as you like, up to
          10 MB.
        </small>
        <span className="upload-picks">
          <label className="button secondary small" htmlFor={filesId}>
            Choose files
            <input
              id={filesId}
              className="visually-hidden"
              type="file"
              multiple
              accept=".md,.zip"
              aria-describedby={helpId}
              disabled={busy}
              onChange={(event) => {
                add(picked(event.target.files));
                // So the same file can be picked again after it's taken out.
                event.target.value = "";
              }}
            />
          </label>
          <label className="button secondary small" htmlFor={folderId}>
            Choose a folder
            <input
              id={folderId}
              className="visually-hidden"
              type="file"
              multiple
              // React has no name for this one. It makes the picker take a folder.
              ref={(box) => box?.setAttribute("webkitdirectory", "")}
              disabled={busy}
              onChange={(event) => {
                add(picked(event.target.files));
                event.target.value = "";
              }}
            />
          </label>
        </span>
      </div>
      {all.length > 0 && (
        <ul className="submit-files upload-list" aria-label="What you picked">
          {all.map((each) => {
            const Icon = ICON[each.kind];
            return (
              <li key={`${each.kind} ${each.name}`}>
                <Icon size={16} strokeWidth={1.75} aria-hidden="true" />
                <span>
                  {each.name}
                  {each.kind === "folder" && (
                    <small className="muted"> {count(each.files.length, "file")}</small>
                  )}
                </span>
                <IconButton
                  label={`Take out ${each.name}`}
                  disabled={busy}
                  onClick={() => {
                    setAll(all.filter((other) => other !== each));
                  }}
                >
                  <X size={15} strokeWidth={1.75} aria-hidden="true" />
                </IconButton>
              </li>
            );
          })}
        </ul>
      )}
      <p className="muted small">
        Each upload is the whole set, and takes the place of the one before.
      </p>
      {error && <ErrorNotice>{error}</ErrorNotice>}
      <div className="actions">
        <Button type="submit" disabled={busy || !all.length}>
          {busy ? "Uploading…" : "Upload"}
        </Button>
        {onCancel && (
          <Button variant="secondary" disabled={busy} onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}

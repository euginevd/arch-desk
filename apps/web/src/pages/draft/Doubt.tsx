import { Button, ErrorNotice } from "@arch-desk/ui";
import { FileQuestion } from "lucide-react";
import { useRef } from "react";
import "./Doubt.css";

/** What was uploaded doesn't read like a design. It's asked about before anything is done with it. */
export function Doubt({
  file,
  mine,
  busy,
  error,
  onFile,
  onAnyway,
}: {
  file: string | null;
  /** Only the person who started it can put another file in its place. */
  mine: boolean;
  busy: boolean;
  error: string | null;
  onFile: (file: File) => void;
  onAnyway: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <section className="doubt" aria-labelledby="doubt">
      <div className="doubt-card">
        <FileQuestion size={34} strokeWidth={1.4} aria-hidden="true" />
        <h2 id="doubt">This doesn't look like a solution design</h2>
        {file && <p className="doubt-file">{file}</p>}
        <p>
          Most of it isn't under headings a design has, such as Summary, Data, Systems or Security.
          Nothing has been done with it yet.
        </p>
        <div className="doubt-do">
          {mine && (
            <>
              <input
                ref={input}
                type="file"
                hidden
                accept=".pdf,.docx,.md,.txt"
                aria-label="Another file"
                onChange={(event) => {
                  const [picked] = event.target.files ?? [];
                  event.target.value = "";
                  if (picked) onFile(picked);
                }}
              />
              <Button disabled={busy} onClick={() => input.current?.click()}>
                {busy ? "One moment…" : "Choose another file"}
              </Button>
            </>
          )}
          <Button variant="secondary" disabled={busy} onClick={onAnyway}>
            It is a design, carry on
          </Button>
        </div>
        <small>
          If you carry on, the desk sorts it into the template and you check each section.
        </small>
        {error && <ErrorNotice>{error}</ErrorNotice>}
      </div>
    </section>
  );
}

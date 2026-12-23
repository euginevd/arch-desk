import { flowchart } from "@arch-desk/diagrams";
import { AssistantMark, Button, ErrorNotice, LinkButton, Notice, Textarea } from "@arch-desk/ui";
import { ImagePlus } from "lucide-react";
import { useCallback, useId, useState } from "react";
import type { Draft, PicturesApi } from "../../api";
import { type DraftPicture, pictureUrl } from "../../api/pictures";
import { useChange, useLoaded } from "../../use-loaded";
import { usePoll } from "../../use-poll";
import { Flowchart } from "../design/Flowchart";
import "./Pictures.css";

const POLL_MS = 1000;

interface PicturesProps {
  draft: Draft;
  pictures: PicturesApi;
  /** The drawing is in the design now, so the page has to load it again. */
  onUsed: () => void;
}

/** The pictures someone sent, and Desk's drawing of each, to check side by side. */
export function Pictures({ draft, pictures, onUsed }: PicturesProps) {
  const { id } = draft;
  const load = useCallback(() => pictures.list(id), [pictures, id]);
  const { data, error, set, reload } = useLoaded(load);
  const change = useChange();
  usePoll(reload, !!data?.some((each) => each.status === "reading") && !change.busy, POLL_MS);
  const all = data ?? [];
  const settle = (picture: string, how: Parameters<PicturesApi["settle"]>[2]) =>
    change.run(async () => {
      set(await pictures.settle(id, picture, how));
      if ("use" in how) onUsed();
    });
  const asks = all.some((each) => ["new", "failed", "kept"].includes(each.status));
  return (
    <section className={all.length ? "pictures" : "pictures none"} aria-label="Pictures">
      {all.length > 0 && (
        <>
          <h2>{all.length === 1 ? "Your picture" : "Your pictures"}</h2>
          {asks && (
            <p className="pictures-says">
              Desk can redraw a diagram so it can be edited, searched and compared. The AI looks at
              the picture to do that, and we can't check a picture for passwords or people's details
              first, so look before you ask.
            </p>
          )}
          <ul>
            {all.map((each) => (
              <li key={`${each.id} ${each.drawn?.code ?? ""}`}>
                <Picture
                  picture={each}
                  url={pictureUrl(id, each.id)}
                  busy={change.busy}
                  canAsk={draft.asking.open && !draft.found.length}
                  onSettle={(how) => void settle(each.id, how)}
                />
              </li>
            ))}
          </ul>
        </>
      )}
      {(change.error ?? error) && <ErrorNotice>{change.error ?? error}</ErrorNotice>}
      <Add
        busy={change.busy}
        onFile={(file) =>
          void change.run(async () => {
            set(await pictures.add(id, file));
          })
        }
      />
    </section>
  );
}

function Add({ busy, onFile }: { busy: boolean; onFile: (file: File) => void }) {
  const id = useId();
  return (
    <label className="pictures-add" htmlFor={id}>
      <ImagePlus size={16} strokeWidth={1.75} aria-hidden="true" />
      {busy ? "Working…" : "Add a picture of a diagram"}
      <input
        id={id}
        type="file"
        className="visually-hidden"
        accept=".png,.jpg,.jpeg,.svg"
        disabled={busy}
        onChange={(event) => {
          const [file] = event.target.files ?? [];
          if (file) onFile(file);
          event.target.value = "";
        }}
      />
    </label>
  );
}

function Picture({
  picture: { name, under, status, drawn, problem },
  url,
  busy,
  canAsk,
  onSettle,
}: {
  picture: DraftPicture;
  url: string;
  busy: boolean;
  canAsk: boolean;
  onSettle: (how: Parameters<PicturesApi["settle"]>[2]) => void;
}) {
  const [code, setCode] = useState(drawn?.code ?? "");
  const [changing, setChanging] = useState(false);
  const title = (
    <p className="picture-name">
      <b>{name}</b>
      {under && <small>Under "{under}"</small>}
    </p>
  );
  if (status === "cannot") {
    return (
      <div className="picture-row">
        {title}
        <Notice tone="warn">
          This kind of picture can't be opened here. Save it as PNG and add it below.
        </Notice>
      </div>
    );
  }
  if (status === "drawn" && drawn) {
    const chart = flowchart(code);
    return (
      <div className="picture-check">
        {title}
        <div className="picture-both">
          <figure>
            <figcaption>Your picture</figcaption>
            <a href={url} target="_blank" rel="noreferrer" title="Open it full size">
              <img src={url} alt={`${name}, as you sent it`} />
            </a>
          </figure>
          <figure>
            <figcaption>Desk's drawing</figcaption>
            {chart ? (
              <Flowchart chart={chart} />
            ) : (
              <p className="picture-broken">These lines can't be drawn yet.</p>
            )}
          </figure>
        </div>
        {drawn.unsure.length > 0 && (
          <Notice tone="warn">
            <b>Desk wasn't sure about:</b>
            <ul className="picture-unsure">
              {drawn.unsure.map((each) => (
                <li key={each}>{each}</li>
              ))}
            </ul>
          </Notice>
        )}
        {changing && (
          <Textarea
            aria-label="The diagram as text"
            className="picture-code"
            rows={Math.min(16, code.split("\n").length + 2)}
            maxLength={8000}
            spellCheck={false}
            value={code}
            onChange={(event) => {
              setCode(event.target.value);
            }}
          />
        )}
        <div className="picture-choices">
          <Button
            small
            disabled={busy || !chart}
            onClick={() => {
              onSettle({ use: code });
            }}
          >
            It matches, use it
          </Button>
          {!changing && (
            <Button
              small
              variant="secondary"
              onClick={() => {
                setChanging(true);
              }}
            >
              Change it
            </Button>
          )}
          <LinkButton
            disabled={busy}
            onClick={() => {
              onSettle({ keep: true });
            }}
          >
            Keep my picture instead
          </LinkButton>
        </div>
      </div>
    );
  }
  return (
    <div className="picture-row">
      <a href={url} target="_blank" rel="noreferrer" title="Open it full size">
        <img src={url} alt={`${name}, as you sent it`} />
      </a>
      <div>
        {title}
        {status === "reading" && (
          <p className="picture-reading" role="status">
            <AssistantMark size={18} working /> Redrawing it…
          </p>
        )}
        {status === "used" && <p>Redrawn in the Diagram section. Your picture stays attached.</p>}
        {status === "kept" && <p>Kept as a picture, in the attached file.</p>}
        {status === "failed" && <p className="picture-problem">{problem}</p>}
        {status !== "reading" && (
          <div className="picture-choices">
            <Button
              small
              variant={status === "new" ? "primary" : "secondary"}
              disabled={busy || !canAsk}
              onClick={() => {
                onSettle({ redraw: true });
              }}
            >
              {status === "new" || status === "kept" ? "Redraw it" : "Redraw it again"}
            </Button>
            {(status === "new" || status === "failed") && (
              <Button
                small
                variant="secondary"
                disabled={busy}
                onClick={() => {
                  onSettle({ keep: true });
                }}
              >
                Keep it as a picture
              </Button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

import { Button, Connection, useEscape } from "@arch-desk/ui";
import { ChevronDown, Download, Share2 } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { copyUrl, type ReviewedDesign } from "../api";
import "./Publish.css";

/** Where an approved design can be published. None of them is built yet, so none is connected. */
const PLACES = ["Confluence", "SharePoint", "Notion"];
const COPIES = [
  { type: "pdf", name: "PDF", mark: "PDF" },
  { type: "word", name: "Word", mark: "W" },
  { type: "markdown", name: "Markdown", mark: "M↓" },
] as const;

/**
 * One button for sharing a design: publish it somewhere, or download a copy. A design that isn't
 * approved can only be downloaded, and the copy says so.
 */
export function Publish({ page }: { page: ReviewedDesign }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLSpanElement>(null);
  const approved = page.decision?.status === "signed";
  useEscape(
    box,
    useCallback(() => {
      setOpen(false);
      button.current?.querySelector("button")?.focus();
    }, []),
  );
  // A click or a Tab to anywhere else closes it.
  useEffect(() => {
    if (!open) return;
    const elsewhere = (event: Event) => {
      if (!(event.target instanceof Node && box.current?.contains(event.target))) setOpen(false);
    };
    document.addEventListener("pointerdown", elsewhere);
    document.addEventListener("focusin", elsewhere);
    return () => {
      document.removeEventListener("pointerdown", elsewhere);
      document.removeEventListener("focusin", elsewhere);
    };
  }, [open]);
  if (page.textDeleted) return null;
  return (
    <div className="publish" ref={box}>
      <span ref={button}>
        <Button
          small
          variant="secondary"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => {
            setOpen(!open);
          }}
        >
          {approved ? (
            <Share2 size={15} strokeWidth={1.75} aria-hidden="true" />
          ) : (
            <Download size={15} strokeWidth={1.75} aria-hidden="true" />
          )}
          {approved ? "Publish" : "Download"}
          <ChevronDown size={14} strokeWidth={2} aria-hidden="true" />
        </Button>
      </span>
      {open && (
        <div className="publish-menu" id={id}>
          {approved && (
            <ul aria-label="Publish to">
              {PLACES.map((name) => (
                <li key={name} className="publish-place">
                  {name}
                  <Connection on={false} />
                </li>
              ))}
            </ul>
          )}
          <ul aria-label="Download">
            {COPIES.map(({ type, name, mark }) => (
              <li key={type}>
                <a
                  href={copyUrl(page.id, page.shown, type)}
                  download
                  onClick={() => {
                    setOpen(false);
                  }}
                >
                  <span className={`publish-mark ${type}`} aria-hidden="true">
                    {mark}
                  </span>
                  Download {name}
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

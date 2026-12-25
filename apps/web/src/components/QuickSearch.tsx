import { AssistantMark, useOverlay } from "@arch-desk/ui";
import { Search } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { DesignSearch, DesignSummary } from "../api";
import { href } from "../route";
import "./QuickSearch.css";

interface Hit {
  id: string;
  label: string;
  hint: string;
  /** Where it goes. Without it, the words go to Desk. */
  to?: string;
  /** The words around what was found inside a design. */
  words?: string;
}

interface QuickSearchProps {
  /** The pages this person can open. */
  pages: readonly { id: string; label: string }[];
  /** For someone who can read designs. */
  designs?: (() => Promise<DesignSummary[]>) | undefined;
  /** Looks inside the designs, for someone who can read them. */
  inside?: ((words: string) => Promise<DesignSearch>) | undefined;
  /** For someone who can ask the desk. */
  onAsk?: ((question: string) => void) | undefined;
}

/** How many letters before it looks inside the designs, and how long after the last one. */
const LEAST = 3;
const PAUSE_MS = 250;

/**
 * What matches: pages first, then up to eight designs by number, name or team, then up to six more by
 * what they say, then asking the desk.
 */
export function hitsFor(
  query: string,
  pages: QuickSearchProps["pages"],
  designs: readonly DesignSummary[],
  asks: boolean,
  inside: DesignSearch["found"] = [],
): Hit[] {
  const wanted = query.trim().toLowerCase();
  // A requester's designs have a page of their own.
  const home = pages.some((page) => page.id === "requests") ? "requests" : "designs";
  const matches = (text: string) => text.toLowerCase().includes(wanted);
  const named = designs
    .filter((design) => [design.id, design.name, design.team.name].some(matches))
    .slice(0, 8);
  return [
    ...pages
      .filter((page) => matches(page.label))
      .map((page) => ({
        id: page.id,
        label: page.label,
        hint: "Page",
        to: href(...page.id.split("/")),
      })),
    ...named.map((design) => ({
      id: design.id,
      label: design.name,
      hint: `${design.id}, ${design.team.name}`,
      to: href(home, design.id),
    })),
    ...inside
      .filter(({ id, hits }) => hits.length && !named.some((each) => each.id === id))
      .slice(0, 6)
      .map(({ id, name, hits: [first] }) => ({
        id,
        label: name,
        hint: first?.heading || "In the design",
        to: href(home, id),
        words: first?.snippet,
      })),
    ...(asks && wanted ? [{ id: "ask", label: query.trim(), hint: "Ask the desk" }] : []),
  ];
}

/** The search in the header. It opens with a click, with / or with Ctrl K. */
export function QuickSearch(props: QuickSearchProps) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const combo = (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k";
      // A / that's being typed somewhere is just a /.
      const typing =
        event.target instanceof Element &&
        event.target.closest("input, textarea, select, [contenteditable='true']");
      const slash = event.key === "/" && !event.ctrlKey && !event.metaKey && !event.altKey;
      if (!combo && !(slash && !typing)) return;
      // A question over the page is answered first.
      if (document.querySelector("[aria-modal='true']")) return;
      event.preventDefault();
      setOpen(true);
    }
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
    };
  }, []);
  return (
    <>
      <button
        type="button"
        className="search-field"
        aria-label="Search"
        onClick={() => {
          setOpen(true);
        }}
      >
        <Search size={16} strokeWidth={1.75} aria-hidden="true" />
        <span>Search</span>
        <kbd aria-hidden="true">/</kbd>
      </button>
      {open && (
        <Palette
          {...props}
          onClose={() => {
            setOpen(false);
          }}
        />
      )}
    </>
  );
}

function Palette({
  pages,
  designs,
  inside,
  onAsk,
  onClose,
}: QuickSearchProps & { onClose: () => void }) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const hint = `Find a design or a page${onAsk ? ", or ask the desk" : ""}`;
  const [found, setFound] = useState<DesignSummary[]>([]);
  const [at, setAt] = useState(0);
  useOverlay(box, { onClose, trap: true });
  const [load] = useState(() => designs);
  useEffect(() => {
    let live = true;
    load?.().then(
      (list) => {
        if (live) setFound(list);
      },
      () => undefined, // The pages and Desk still work without them.
    );
    return () => {
      live = false;
    };
  }, [load]);
  const [look] = useState(() => inside);
  const wanted = query.trim();
  /** What the last search said, and which words it was for. */
  const [within, setWithin] = useState<{ words: string; found: DesignSearch["found"] } | null>(
    null,
  );
  const long = look !== undefined && wanted.length >= LEAST;
  useEffect(() => {
    if (!look || wanted.length < LEAST) return;
    let live = true;
    const wait = setTimeout(() => {
      look(wanted).then(
        ({ found: some }) => {
          if (live) setWithin({ words: wanted, found: some });
        },
        () => {
          // The names, the pages and Desk still work without it.
          if (live) setWithin({ words: wanted, found: [] });
        },
      );
    }, PAUSE_MS);
    return () => {
      live = false;
      clearTimeout(wait);
    };
  }, [look, wanted]);
  const looking = long && within?.words !== wanted;
  const hits = hitsFor(
    query,
    pages,
    found,
    Boolean(onAsk),
    long && !looking ? (within?.found ?? []) : [],
  );
  // The arrow keys move between the hits while the box keeps the focus.
  const current = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (typeof current.current?.scrollIntoView === "function") {
      current.current.scrollIntoView({ block: "nearest" });
    }
  }, [at]);

  function choose(hit: Hit | undefined) {
    if (!hit) return;
    onClose();
    if (hit.to) window.location.hash = hit.to;
    else onAsk?.(hit.label);
  }
  return createPortal(
    <div
      className="scrim palette-scrim"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={box}
        className="palette"
        role="dialog"
        aria-modal="true"
        aria-label="Search"
        tabIndex={-1}
      >
        <label className="palette-search" htmlFor={id}>
          <Search size={18} strokeWidth={1.75} aria-hidden="true" />
          <span className="visually-hidden">{hint}</span>
          <input
            id={id}
            data-autofocus
            role="combobox"
            aria-expanded={hits.length > 0}
            aria-controls={`${id}-list`}
            aria-activedescendant={hits[at] && `${id}-${String(at)}`}
            autoComplete="off"
            maxLength={200}
            placeholder={hint}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setAt(0);
            }}
            onKeyDown={(event) => {
              if (event.key === "ArrowDown") setAt(Math.min(at + 1, hits.length - 1));
              else if (event.key === "ArrowUp") setAt(Math.max(at - 1, 0));
              else if (event.key === "Enter") choose(hits[at]);
              else return;
              event.preventDefault();
            }}
          />
          <kbd aria-hidden="true">Esc</kbd>
        </label>
        <div className="palette-list" id={`${id}-list`} role="listbox" aria-label="What was found">
          {hits.map((hit, index) => (
            <button
              key={hit.id}
              type="button"
              role="option"
              id={`${id}-${String(index)}`}
              ref={index === at ? current : undefined}
              tabIndex={-1}
              aria-selected={index === at}
              onClick={() => {
                choose(hit);
              }}
            >
              {!hit.to && <AssistantMark size={20} />}
              <span>
                {hit.label}
                {hit.words && <em>{hit.words}</em>}
              </span>
              <small>{hit.hint}</small>
            </button>
          ))}
        </div>
        {(looking || !hits.length) && (
          <p className="palette-none" role="status">
            {looking ? "Looking inside the designs…" : "Nothing matches."}
          </p>
        )}
      </div>
    </div>,
    document.body,
  );
}

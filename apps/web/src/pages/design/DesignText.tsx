import { Badge, Button, ErrorNotice, IconButton, LinkButton, Notice } from "@arch-desk/ui";
import { MessageSquarePlus } from "lucide-react";
import { memo, useEffect, useRef, useState } from "react";
import type {
  DesignComment,
  DesignFinding,
  DesignSection,
  ReviewApi,
  ReviewedDesign,
} from "../../api";
import { day } from "../../when";
import { FindingButton } from "./AgentLanes";
import { Comment, Write } from "./Comment";
import { isOn, paint, type Picked, rangeOf } from "./comment-place";
import { DesignOrigin } from "./DesignOrigin";
import { Markdown } from "./Markdown";
import { useComments } from "./use-comments";
import { usePicked } from "./use-picked";
import { agentLabel, list, type May, plural } from "./words";

/** Says which template it's in, for the Word file's footer. It isn't part of the design. */
const TEMPLATE_MARK = /^<!-- Template: .* -->\s*/m;

export const sectionId = (id: string) => `design-${id}`;

const from = ({ source }: ReviewedDesign) =>
  source.kind === "repo"
    ? `From ${source.repo} at ${source.commit.slice(0, 7)}: ${list(source.files)}`
    : `From ${list(source.files)}`;

function Beside({
  findings,
  onOpen,
}: {
  findings: readonly DesignFinding[];
  onOpen: (finding: DesignFinding) => void;
}) {
  return (
    <ul className="beside">
      {findings.map((finding) => (
        <li key={finding.id}>
          <FindingButton finding={finding} onOpen={onOpen} />
          <small>
            {finding.provisional ? "Just found" : finding.id}, by{" "}
            {finding.addedBy?.name ??
              `the ${list(finding.raisedBy.map((ref) => agentLabel(ref).toLowerCase()))}`}
            {finding.claim && !finding.claim.checked && finding.status === "open" && (
              <>
                {" "}
                <Badge tone="info">Marked fixed</Badge>
              </>
            )}
          </small>
        </li>
      ))}
    </ul>
  );
}

const Section = memo(function Section({
  section,
  quote,
  open,
}: {
  section: DesignSection;
  quote: string | null;
  open: boolean;
}) {
  const Heading = section.level > 2 ? "h4" : "h3";
  return (
    <div className={open ? "words open" : "words"} data-words={section.id}>
      {section.heading && <Heading>{section.heading}</Heading>}
      {section.text ? (
        <Markdown text={section.text.replace(TEMPLATE_MARK, "")} quote={quote} drawn />
      ) : (
        !section.heading && <p className="muted">Nothing here.</p>
      )}
    </div>
  );
});

/** The facts the design states in its tables, so nobody has to look for them. */
export function Facts({ facts }: { facts: ReviewedDesign["facts"] }) {
  const { owner, technicalOwner, hosting, overseas, sensitivity, systems } = facts;
  const rows = [
    ["Business owner", owner],
    ["Technical owner", technicalOwner],
    ["Runs in", hosting],
    ["Data overseas", overseas?.says],
    ["Data sensitivity", sensitivity.join(", ")],
    ["Systems", systems.join(", ")],
  ].filter((row): row is [string, string] => Boolean(row[1]));
  if (!rows.length) return null;
  return (
    <dl className="key-facts" aria-label="Key facts">
      {rows.map(([name, says]) => (
        <div key={name}>
          <dt>{name}</dt>
          <dd>{says}</dd>
        </div>
      ))}
    </dl>
  );
}

interface DesignTextProps {
  page: ReviewedDesign;
  /** The finding that's open, to mark its words. */
  open: DesignFinding | null;
  onOpen: (finding: DesignFinding) => void;
  comments: {
    api: ReviewApi;
    may: May;
    /** The comment the address names. */
    linked: string | null;
    /** This person has read what's here. */
    onRead: () => void;
  };
}

/** A comment being written: on some words, or on a whole section. */
type Starting = { section: string } & (Picked | { quote: null; before: ""; after: "" });

const NAMES = { all: "comment", open: "comment-open", starting: "comment-starting" } as const;

/** The design's own words, with each finding and comment beside the part it's about. */
export function DesignText({ page, open, onOpen, comments: given }: DesignTextProps) {
  const { api, may, linked, onRead } = given;
  const comments = useComments(api, page, onRead, may.comments);
  const root = useRef<HTMLElement>(null);
  const [at, setAt] = useState<string | null>(linked);
  const [starting, setStarting] = useState<Starting | null>(null);
  const [all, setAll] = useState(false);
  const canStart = may.comments && may.write && may.latest && !page.textDeleted;
  const picked = usePicked(root, canStart && !starting);

  const found = comments.list ?? [];
  const resolved = found.filter((each) => each.resolved).length;
  // The one the address names shows even when it's been resolved.
  const shown = found.filter((each) => all || !each.resolved || each.id === at);

  const words = useRef(new Map<string, Range>());
  const { list: loaded } = comments;
  useEffect(() => {
    const inSection = (id: string) =>
      root.current?.querySelector(`[data-words="${CSS.escape(id)}"]`) ?? null;
    const ranges = new Map<string, Range>();
    for (const { id, quote, place, resolved: done } of loaded ?? []) {
      if ((done && !all && id !== at) || quote === null || !place?.section || place.nth === null) {
        continue;
      }
      const element = inSection(place.section);
      const range = element && rangeOf(element, quote, place.nth);
      if (range) ranges.set(id, range);
    }
    words.current = ranges;
    const now = at === null ? undefined : ranges.get(at);
    paint(
      NAMES.all,
      [...ranges.values()].filter((each) => each !== now),
    );
    paint(NAMES.open, now ? [now] : []);
    return () => {
      paint(NAMES.all, []);
      paint(NAMES.open, []);
    };
  }, [loaded, all, at, page.sections, open]);

  // The words stay marked while someone types, when the browser's own selection has gone.
  const selection = useRef<Range | null>(null);
  useEffect(() => {
    paint(NAMES.starting, starting?.quote && selection.current ? [selection.current] : []);
    return () => {
      paint(NAMES.starting, []);
    };
  }, [starting]);

  const cards = useRef(new Map<string, HTMLElement>());
  const goTo = (id: string) => {
    setAt(id);
    requestAnimationFrame(() => {
      cards.current.get(id)?.scrollIntoView({ block: "nearest" });
      cards.current.get(id)?.focus({ preventScroll: true });
    });
  };
  // An address that names one opens at it, once.
  const ready = comments.list !== null;
  useEffect(() => {
    if (!ready || !linked) return;
    const frame = requestAnimationFrame(() => {
      cards.current.get(linked)?.scrollIntoView({ block: "center" });
      cards.current.get(linked)?.focus({ preventScroll: true });
    });
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [ready, linked]);

  const start = (next: Starting) => {
    const chosen = document.getSelection();
    selection.current =
      next.quote !== null && chosen?.rangeCount ? chosen.getRangeAt(0).cloneRange() : null;
    setStarting(next);
  };
  const card = (each: DesignComment) => (
    <Comment
      key={each.id}
      comment={each}
      comments={comments}
      canWrite={may.write}
      open={at === each.id}
      onShow={
        each.place && !each.place.changed
          ? () => {
              setAt(each.id);
              const element =
                words.current.get(each.id)?.startContainer.parentElement ??
                document.getElementById(sectionId(each.place?.section ?? ""));
              element?.scrollIntoView({ block: "nearest" });
            }
          : undefined
      }
      box={(element: HTMLElement | null) => {
        if (element) cards.current.set(each.id, element);
        else cards.current.delete(each.id);
      }}
    />
  );
  const findings = page.review?.findings ?? [];
  const known = new Set(page.sections.map((each) => each.id));
  const whole = findings.filter((each) => !each.section || !known.has(each.section));
  const lost = shown.filter((each) => !each.place?.section || !known.has(each.place.section));
  return (
    // A click on marked words opens their comment. A keyboard has the comment itself, beside them.
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions
    <section
      ref={root}
      className="design-text"
      aria-label="The design"
      onClick={(event) => {
        if (document.getSelection()?.isCollapsed === false) return;
        const on = [...words.current].find(([, range]) =>
          isOn(range, event.clientX, event.clientY),
        );
        if (on) goTo(on[0]);
      }}
    >
      <p className="design-from">
        {from(page)}
        {canStart && ". Select any words to comment on them."}
      </p>
      <DesignOrigin page={page} />
      {resolved > 0 && (
        <p className="comments-resolved">
          <LinkButton
            className="small"
            aria-pressed={all}
            onClick={() => {
              setAll(!all);
            }}
          >
            {all ? "Hide" : "Show"} {plural(resolved, "resolved comment")}
          </LinkButton>
        </p>
      )}
      {comments.error && <ErrorNotice>{comments.error}</ErrorNotice>}
      <Facts facts={page.facts} />
      {page.textDeleted && (
        <Notice tone="info">
          The design&apos;s words and files were deleted on {day(page.textDeleted.at)}, because your
          organisation only keeps them for so long. The findings and the decision stay. Its
          fingerprint (SHA-256) is <code>{page.textDeleted.sha256}</code>.
        </Notice>
      )}
      {whole.length > 0 && (
        <section className="design-part" aria-label="About the whole design">
          <div className="words">
            <p className="muted">
              {page.textDeleted
                ? "What the agents found, without the words beside it."
                : "These are about the whole design, not one part of it."}
            </p>
          </div>
          <Beside findings={whole} onOpen={onOpen} />
        </section>
      )}
      {lost.length > 0 && (
        <section className="design-part" aria-label="Comments on words that have gone">
          <div className="words">
            <p className="muted">
              {page.textDeleted
                ? "What people said, without the words beside it."
                : "These comments are on parts that aren't in this version."}
            </p>
          </div>
          <div className="design-margin">{lost.map(card)}</div>
        </section>
      )}
      {page.sections.map((section) => {
        const own = findings.filter((each) => each.section === section.id);
        const isOpen = open?.section === section.id;
        const said = shown.filter((each) => each.place?.section === section.id);
        const writing = starting?.section === section.id ? starting : null;
        const name = section.heading || "the start";
        return (
          <section
            key={section.id}
            id={sectionId(section.id)}
            className="design-part"
            aria-label={section.heading || "Before the first heading"}
          >
            <Section
              section={section}
              open={isOpen}
              quote={isOpen && open.evidence.kind === "quoted" ? open.evidence.quote : null}
            />
            {canStart && (
              <IconButton
                className="comment-section"
                label={`Comment on the whole of ${name}`}
                onClick={() => {
                  start({ section: section.id, quote: null, before: "", after: "" });
                }}
              >
                <MessageSquarePlus size={16} strokeWidth={1.75} aria-hidden="true" />
              </IconButton>
            )}
            {(own.length > 0 || said.length > 0 || writing) && (
              <div className="design-margin">
                {own.length > 0 && <Beside findings={own} onOpen={onOpen} />}
                {writing && (
                  <div className="comment comment-open">
                    <p className="comment-on">{writing.quote ?? `The whole of ${name}`}</p>
                    <Write
                      key={writing.quote}
                      label="Your comment"
                      send="Comment"
                      onSend={(typed) => comments.start({ ...writing, words: typed })}
                      onClose={() => {
                        setStarting(null);
                      }}
                    />
                  </div>
                )}
                {said.map(card)}
              </div>
            )}
          </section>
        );
      })}
      {picked && (
        <Button
          variant="secondary"
          small
          className="comment-start"
          style={{ top: picked.top, left: picked.left }}
          // Pressing it would let go of the words first.
          onPointerDown={(event) => {
            event.preventDefault();
          }}
          onClick={() => {
            const { section, quote, before, after } = picked;
            start({ section, quote, before, after });
            // The mark shows them from here.
            document.getSelection()?.removeAllRanges();
          }}
        >
          <MessageSquarePlus size={15} strokeWidth={1.75} aria-hidden="true" />
          Comment
        </Button>
      )}
    </section>
  );
}

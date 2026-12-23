import { Button, LinkButton, Select, TabPanel, Tabs } from "@arch-desk/ui";
import { ArrowRight } from "lucide-react";
import { type ReactNode, useState } from "react";
import type { Draft, DraftSection, DraftsApi, Left, Original } from "../../api";
import { useChange } from "../../use-loaded";
import { Markdown } from "../design/Markdown";
import "./WhatChanged.css";

type Kind = "moved" | "reworded" | "missing" | "left";

/** What Desk did with their document: what moved, what it reworded, what's missing and what's left out. */
export function WhatChanged({
  draft,
  drafts,
  busy,
  onPutBack,
}: {
  draft: Draft;
  drafts: DraftsApi;
  busy: boolean;
  onPutBack: (left: number, section: string) => Promise<boolean>;
}) {
  const { sections, rewrite } = draft;
  const left = rewrite?.left ?? [];
  const look = left.filter((each) => each.look).length;
  const lists: Record<Kind, number> = {
    moved: sections.filter((each) => each.was?.moved).length,
    reworded: sections.filter((each) => each.was?.reworded).length,
    missing: sections.filter((each) => each.state === "empty").length,
    left: left.length,
  };
  // It opens on what needs them most.
  const [tab, setTab] = useState<Kind>(
    look ? "left" : lists.missing ? "missing" : lists.moved ? "moved" : "reworded",
  );
  const label = (kind: Kind, words: string) => ({
    id: kind,
    label: words,
    badge: lists[kind] ? String(lists[kind]) : null,
  });
  return (
    <section className="changed" aria-labelledby="changed">
      <header>
        <h2 id="changed">What changed</h2>
        {rewrite?.template && <p>Solution design template v{rewrite.template}</p>}
      </header>
      <Tabs<Kind>
        label="What changed"
        tabs={[
          label("moved", "Moved"),
          label("reworded", "Reworded"),
          label("missing", "Missing"),
          label("left", "Left out"),
        ]}
        current={tab}
        onChange={setTab}
      />
      <TabPanel id={tab}>
        {lists[tab] === 0 && <p className="changed-none">{NONE[tab]}</p>}
        {tab === "moved" && (
          <List
            of={sections.filter((each) => each.was?.moved)}
            says={(each) => (
              <span className="changed-from">
                {each.was?.under.join(", ") || "The start of your document"}
                <ArrowRight size={14} strokeWidth={2} aria-label="is now in" />
              </span>
            )}
          />
        )}
        {tab === "reworded" && (
          <>
            <p className="changed-says">
              Desk made these fit the template. "See your words" on each one puts yours beside it.
            </p>
            <List of={sections.filter((each) => each.was?.reworded)} />
          </>
        )}
        {tab === "missing" && (
          <>
            {lists.missing > 0 && (
              <p className="changed-says">Your document doesn't say. Desk hasn't guessed.</p>
            )}
            <List of={sections.filter((each) => each.state === "empty")} />
          </>
        )}
        {tab === "left" && (
          <ul className="changed-left">
            {[...left]
              .sort((a, b) => Number(b.look) - Number(a.look))
              .map((each) => (
                <LeftOut
                  key={each.at}
                  left={each}
                  sections={sections}
                  busy={busy}
                  onRead={() => drafts.original(draft.id, { left: each.at })}
                  onPutBack={(section) => onPutBack(each.at, section)}
                />
              ))}
          </ul>
        )}
      </TabPanel>
    </section>
  );
}

const NONE: Record<Kind, string> = {
  moved: "Everything is where you had it.",
  reworded: "Every word is yours.",
  missing: "Nothing's missing. Every section has something in it.",
  left: "Nothing was left out.",
};

/** Sections, each a way to it on the page. */
function List({
  of,
  says,
}: {
  of: readonly DraftSection[];
  says?: (section: DraftSection) => ReactNode;
}) {
  return (
    <ul className="changed-list">
      {of.map((each) => (
        <li key={each.id}>
          {says?.(each)}
          <LinkButton
            onClick={() => {
              const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
              document
                .getElementById(`section-${each.id}`)
                ?.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" });
            }}
          >
            {each.heading}
          </LinkButton>
          {each.state === "empty" && each.needed && <small>A review needs this</small>}
        </li>
      ))}
    </ul>
  );
}

/** How much of a part shows before it's opened. */
const SHORT = 160;

function LeftOut({
  left: { under, text, why, look },
  sections,
  busy,
  onRead,
  onPutBack,
}: {
  left: Left;
  sections: readonly DraftSection[];
  busy: boolean;
  onRead: () => Promise<Original>;
  onPutBack: (section: string) => Promise<boolean>;
}) {
  const [choosing, setChoosing] = useState(false);
  const [section, setSection] = useState("");
  const [whole, setWhole] = useState<Original | null>(null);
  const { busy: reading, error, run } = useChange();
  const name = under ?? `${text.slice(0, 40)}…`;
  return (
    <li className={look ? "look" : undefined}>
      <div className="changed-part">
        <p>
          <b>{under ?? "The start of your document"}</b>
          <small>{look ? `Have a look: ${lower(why)}` : why}</small>
        </p>
        {whole ? (
          <div className="changed-whole">
            {whole.map((each, i) => (
              <Markdown key={i} text={each.text} drawn />
            ))}
          </div>
        ) : (
          <p className="changed-text">
            {plain(text).slice(0, SHORT)}
            {plain(text).length > SHORT && "…"}
          </p>
        )}
        {error && <small role="alert">{error}</small>}
        {(plain(text).length > SHORT || text.includes("|") || text.includes("```")) && (
          <LinkButton
            disabled={reading}
            aria-label={`${whole ? "Show less" : "Read all of it"}: ${name}`}
            onClick={() => {
              if (whole) setWhole(null);
              else {
                void run(async () => {
                  setWhole(await onRead());
                });
              }
            }}
          >
            {whole ? "Show less" : "Read all of it"}
          </LinkButton>
        )}
      </div>
      {choosing ? (
        <div className="changed-put">
          <Select
            aria-label={`Section for ${name}`}
            data-autofocus
            value={section}
            onChange={(event) => {
              setSection(event.target.value);
            }}
          >
            <option value="">Which section?</option>
            {sections.map((each) => (
              <option key={each.id} value={each.id}>
                {each.heading}
              </option>
            ))}
          </Select>
          <Button small disabled={busy || !section} onClick={() => void onPutBack(section)}>
            Put it in
          </Button>
        </div>
      ) : (
        <Button
          small
          variant="secondary"
          disabled={busy}
          aria-label={`Put it back: ${name}`}
          onClick={() => {
            setChoosing(true);
          }}
        >
          Put it back
        </Button>
      )}
    </li>
  );
}

const lower = (words: string) => words.charAt(0).toLowerCase() + words.slice(1);
/** The words without their Markdown, for a line or two of them. */
const plain = (text: string) =>
  text
    .replace(/^\s*\|?[\s:|-]+\|?\s*$/gm, "")
    .replace(/[|*_`#>]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

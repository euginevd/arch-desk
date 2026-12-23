import {
  Badge,
  Button,
  EmptyState,
  ErrorNotice,
  Loading,
  PageHeader,
  Skeleton,
  TabPanel,
  Tabs,
} from "@arch-desk/ui";
import { useState } from "react";
import type { DesignSummary } from "../api";
import { LoadReview } from "../components/LoadReview";
import { SubmitDesign } from "../components/SubmitDesign";
import { designRow, WorkRows } from "../components/WorkRows";
import { count, isMoving, standing } from "../design-words";
import type { PageProps } from "../menu";
import { href } from "../route";
import { useLoaded } from "../use-loaded";
import { usePoll } from "../use-poll";
import { day } from "../when";
import { DesignPage } from "./DesignPage";
import "./DesignsPage.css";

const VIEWS = [
  { id: "board", label: "Board" },
  { id: "list", label: "List" },
] as const;
type View = (typeof VIEWS)[number]["id"];

const COLUMNS = [
  { id: "intake", label: "Intake" },
  { id: "architecture", label: "Architecture" },
  { id: "testing", label: "Testing" },
  { id: "signed", label: "Signed" },
] as const;

/** Every design, by stage. #/designs/<id> is one design's review page. */
export function DesignsPage(props: PageProps) {
  const [view, setView] = useState<View>("board");
  return props.path.length ? (
    <DesignPage key={props.path[0]} {...props} />
  ) : (
    <AllDesigns {...props} view={view} onView={setView} />
  );
}

function AllDesigns({
  api,
  me,
  view,
  onView,
}: PageProps & { view: View; onView: (to: View) => void }) {
  const { data: designs, error, reload } = useLoaded(api.designs.list);
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(false);
  usePoll(reload, designs?.some(isMoving) ?? false);
  const signs = me.can.includes("decisions.decide");
  const submits = me.can.includes("designs.submit");
  const add = (
    <Button
      onClick={() => {
        setSending(true);
      }}
    >
      Add a design
    </Button>
  );
  const load = me.can.includes("reviews.load") && (
    <Button
      variant="secondary"
      onClick={() => {
        setLoading(true);
      }}
    >
      Load a review
    </Button>
  );
  return (
    <>
      <PageHeader
        title="Designs"
        line="Every design being worked on, from intake to signature."
        actions={
          designs?.length ? (
            <>
              {load}
              {submits && add}
            </>
          ) : (
            load
          )
        }
      />
      {error ? (
        <ErrorNotice>{error}</ErrorNotice>
      ) : !designs ? (
        <>
          <Loading>Loading the designs…</Loading>
          <Skeleton rows={5} />
        </>
      ) : !designs.length ? (
        <EmptyState title="No designs yet." action={submits ? add : undefined}>
          {submits
            ? "Send in your first one. Its card shows who has it and what it's waiting for."
            : "Each one shows here once a project team sends it in."}
        </EmptyState>
      ) : (
        <>
          <div className="board-bar">
            <Tabs label="How to see them" tabs={VIEWS} current={view} onChange={onView} />
            <span className="muted small">
              Cards move by themselves when a stage finishes or someone signs.
            </span>
          </div>
          <TabPanel id={view}>
            {view === "board" ? (
              <Board designs={designs} signs={signs} />
            ) : (
              <WorkRows label="Designs" rows={designs.map((each) => designRow(each, signs))} />
            )}
          </TabPanel>
        </>
      )}
      {loading && (
        <LoadReview
          api={api.decisions}
          me={me}
          onLoaded={() => void reload().catch(() => undefined)}
          onClose={() => {
            setLoading(false);
          }}
        />
      )}
      {sending && (
        <SubmitDesign
          api={api.designs}
          me={me}
          onSent={() => void reload().catch(() => undefined)}
          onClose={() => {
            setSending(false);
          }}
        />
      )}
    </>
  );
}

function Board({ designs, signs }: { designs: readonly DesignSummary[]; signs: boolean }) {
  return (
    <div className="board">
      {COLUMNS.map(({ id, label }) => {
        const cards = designs.filter((each) => each.column === id);
        return (
          <section key={id} className="board-column" aria-labelledby={`column-${id}`}>
            <h2 id={`column-${id}`}>
              {label} <span>{cards.length}</span>
            </h2>
            {cards.length ? (
              <ul>
                {cards.map((each) => (
                  <li key={each.id}>
                    <Card design={each} signs={signs} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="board-none">Nothing here now.</p>
            )}
          </section>
        );
      })}
    </div>
  );
}

function Card({ design, signs }: { design: DesignSummary; signs: boolean }) {
  const { review, openFindings, stuck, days, column } = design;
  const { badge } = standing(design, signs);
  // How long it's been here says the rest for one that's stuck, and for one that's signed.
  const says = review && review.status !== "signed" && review.status !== "stopped" ? badge : null;
  return (
    <a
      className={stuck ? "board-card stuck" : "board-card"}
      href={href("designs", design.id)}
      title={stuck?.reason}
    >
      <b>{design.name}</b>
      <p>{stuck && stuck.kind !== "slow" ? stuck.reason : design.who.says}</p>
      <span className="board-badges">
        {says && <Badge tone={says.tone}>{says.says}</Badge>}
        {review?.status === "stopped" && <Badge tone="bad">Stopped</Badge>}
        {!review ? (
          <Badge>Not reviewed yet</Badge>
        ) : openFindings ? (
          <Badge>{count(openFindings, "open finding")}</Badge>
        ) : review.status === "drafted" || review.status === "signed" ? (
          <Badge tone="good">No open findings</Badge>
        ) : null}
      </span>
      <span className="board-foot">
        <Who design={design} />
        <span className={stuck ? "board-late" : undefined}>
          {column === "signed"
            ? `Signed ${day(design.since)}`
            : stuck
              ? days
                ? `Stuck ${count(days, "day")}`
                : "Stuck today"
              : days
                ? `${count(days, "day")} here`
                : "Today"}
        </span>
      </span>
    </a>
  );
}

const MARKS: Record<string, string> = {
  "chief-architect": "CA",
  "enterprise-architect": "EA",
  "domain-architect": "DA",
  "solution-architect": "SA",
  "security-architect": "SE",
};
const TURNS: Record<DesignSummary["who"]["turn"], string> = {
  agents: "AT",
  "project-team": "PT",
  "named-architect": "NA",
  "rules-owner": "RO",
  nobody: "",
};

/** Who has it now, as small marks. The card's line says the same in words. */
function Who({ design: { who } }: { design: DesignSummary }) {
  const marks = who.agents.length ? who.agents.map((name) => MARKS[name] ?? "") : [TURNS[who.turn]];
  return (
    <span className="board-who" aria-hidden="true">
      {marks.filter(Boolean).map((mark) => (
        <span key={mark} className="avatar square">
          {mark}
        </span>
      ))}
    </span>
  );
}

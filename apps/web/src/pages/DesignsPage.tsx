import {
  Badge,
  Button,
  EmptyState,
  ErrorNotice,
  Loading,
  PageHeader,
  Skeleton,
} from "@arch-desk/ui";
import { ArrowRight } from "lucide-react";
import { useState } from "react";
import type { DesignSummary } from "../api";
import { AgentIcon } from "../components/AgentIcon";
import { LoadReview } from "../components/LoadReview";
import { PersonIcon } from "../components/PersonIcon";
import { count, isMoving, standing } from "../design-words";
import type { PageProps } from "../menu";
import { capital, inWords, RiskBadge, TimeLeft } from "../review-words";
import { href } from "../route";
import { useLoaded } from "../use-loaded";
import { usePoll } from "../use-poll";
import { day } from "../when";
import { DesignPage } from "./DesignPage";
import { agentLabel } from "./design/words";
import "./DecisionsPage.css";
import "./DesignsPage.css";

/** Whose turn each design is on. The words are the filter's. */
const FILTERS = [
  { id: "all", label: "All", has: () => true },
  { id: "waiting", label: "Waiting on you", has: (each) => turn(each) === "you" },
  { id: "agents", label: "With the AI architects", has: (each) => turn(each) === "agents" },
  { id: "teams", label: "Back with teams", has: (each) => turn(each) === "team" },
  { id: "signed", label: "Signed", has: (each) => each.column === "signed" },
] as const satisfies readonly {
  id: string;
  label: string;
  has: (design: DesignSummary) => boolean;
}[];
type Filter = (typeof FILTERS)[number]["id"];

function turn({ who, column }: DesignSummary) {
  if (column === "signed") return "nobody";
  return { "named-architect": "you", agents: "agents", "project-team": "team" }[who.turn as string];
}

/** Every design, by whose turn it is. #/designs/<id> is one design's own page. */
export function DesignsPage(props: PageProps) {
  return props.path.length ? (
    <DesignPage key={props.path[0]} {...props} />
  ) : (
    <AllDesigns {...props} />
  );
}

function AllDesigns({ api, me }: PageProps) {
  const { data: designs, error, reload } = useLoaded(api.designs.list);
  const [loading, setLoading] = useState(false);
  usePoll(reload, designs?.some(isMoving) ?? false);
  return (
    <>
      <PageHeader
        title="Reviews"
        line="Every design, with the ones that need you first."
        actions={
          me.can.includes("reviews.load") && (
            <Button
              variant="secondary"
              onClick={() => {
                setLoading(true);
              }}
            >
              Load a review
            </Button>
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
        <EmptyState title="No designs yet.">
          Each one shows here once a project team sends it in.
        </EmptyState>
      ) : (
        <Reviews designs={designs} signs={me.can.includes("decisions.decide")} />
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
    </>
  );
}

const TURNS = ["you", "agents", "team", undefined, "nobody"];
/** Whose turn it is, then late ones, then the most serious, then the oldest. */
const byNeed = (a: DesignSummary, b: DesignSummary) =>
  TURNS.indexOf(turn(a)) - TURNS.indexOf(turn(b)) ||
  Number((b.answerIn ?? 0) < 0) - Number((a.answerIn ?? 0) < 0) ||
  b.serious.high - a.serious.high ||
  b.serious.medium - a.serious.medium ||
  a.submittedAt.localeCompare(b.submittedAt);

function Reviews({ designs, signs }: { designs: readonly DesignSummary[]; signs: boolean }) {
  const [now, setNow] = useState<Filter>("all");
  const sorted = [...designs].sort(byNeed);
  const tabs = FILTERS.map(({ id, label, has }) => ({
    id,
    label: id === "waiting" && !signs ? "Waiting on an architect" : label,
    rows: sorted.filter(has),
  }));
  const rows = tabs.find(({ id }) => id === now)?.rows ?? [];
  return (
    <>
      <div className="register-tabs review-tabs" role="group" aria-label="Show">
        {tabs.map(({ id, label, rows: { length } }) => (
          <button
            key={id}
            type="button"
            className="tab"
            aria-pressed={id === now}
            onClick={() => {
              setNow(id);
            }}
          >
            {label}
            <span className="register-count">{length}</span>
          </button>
        ))}
      </div>
      {rows.length ? (
        <ul className="review-rows" aria-label="Reviews">
          {rows.map((each) => (
            <li key={each.id}>
              <Row design={each} signs={signs} />
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title="Nothing here now.">
          {now === "waiting"
            ? "A design shows here once the AI architects have finished with it."
            : "The other lists have the rest."}
        </EmptyState>
      )}
    </>
  );
}

function Row({ design, signs }: { design: DesignSummary; signs: boolean }) {
  const { stuck, days, review, column, answerIn } = design;
  const { badge } = standing(design, signs);
  const signed = column === "signed";
  return (
    <a className="review-row" href={href("designs", design.id)}>
      <span className="review-state">
        {review?.status === "drafted" ? (
          <RiskBadge design={design} />
        ) : review?.status === "stopped" ? (
          <Badge tone="bad">Stopped</Badge>
        ) : (
          <Badge tone={badge.tone}>{badge.says}</Badge>
        )}
      </span>
      <span className="desk-what">
        <b>{design.name}</b>
        <small>
          {design.team.name}, version {design.version}, from {design.submittedBy.name}
        </small>
      </span>
      <span className="review-why">
        {stuck?.reason ??
          (review?.status === "drafted" ? toWeigh(design) : !signed && design.who.says)}
      </span>
      <Who design={design} signs={signs} />
      <span className="review-when">
        {answerIn !== null ? (
          <TimeLeft days={answerIn} />
        ) : signed ? (
          day(design.since)
        ) : days ? (
          `${count(days, "day")} here`
        ) : (
          "Since today"
        )}
      </span>
      <ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" />
    </a>
  );
}

/** "Three to weigh, one of them high" */
function toWeigh({ serious: { high, medium }, openFindings }: DesignSummary): string {
  const all = high + medium;
  if (!all) return openFindings ? "Only advice is left" : "Meets every must, nothing to weigh";
  const says = `${capital(inWords(all))} to weigh`;
  if (!high) return says;
  return high === all ? `${says}, high` : `${says}, ${inWords(high)} of them high`;
}

/** Who has it now: the agents by name, or the person whose turn it is. */
function Who({ design: { who, team }, signs }: { design: DesignSummary; signs: boolean }) {
  if (who.turn === "agents") {
    return (
      <span className="review-who">
        {who.agents.map((name) => (
          <AgentIcon key={name} agent={name} />
        ))}
        {who.agents.length === 1 ? agentLabel(who.agents[0] ?? "") : "AI architects"}
      </span>
    );
  }
  if (who.turn === "nobody") return null;
  const person = {
    "project-team": team.name,
    "named-architect": signs ? "You" : "Named architect",
    "rules-owner": "Rules owner",
  }[who.turn];
  return (
    <span className="review-who">
      <PersonIcon signs={who.turn === "named-architect"} />
      {person}
    </span>
  );
}

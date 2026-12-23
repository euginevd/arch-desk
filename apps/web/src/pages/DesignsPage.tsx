import {
  Badge,
  Button,
  EmptyState,
  ErrorNotice,
  Loading,
  PageHeader,
  Skeleton,
} from "@arch-desk/ui";
import { useState } from "react";
import type { DesignSummary } from "../api";
import { AgentIcon } from "../components/AgentIcon";
import { LoadReview } from "../components/LoadReview";
import { PersonIcon } from "../components/PersonIcon";
import { count, isMoving, standing } from "../design-words";
import type { PageProps } from "../menu";
import { href } from "../route";
import { useLoaded } from "../use-loaded";
import { usePoll } from "../use-poll";
import { day } from "../when";
import { DesignPage } from "./DesignPage";
import { agentLabel } from "./design/words";
import "./DesignsPage.css";

const COLUMNS = [
  { id: "intake", label: "Intake" },
  { id: "architecture", label: "Architecture" },
  { id: "testing", label: "Testing" },
  { id: "signed", label: "Signed" },
] as const;

/** Every design, by stage. #/designs/<id> is one design's own page. */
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
        title="Designs"
        line="Every design being worked on, from intake to signature."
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
        <Board
          designs={designs}
          signs={me.can.includes("decisions.decide")}
          testing={me.features.includes("assurance-team")}
        />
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

interface BoardProps {
  designs: readonly DesignSummary[];
  signs: boolean;
  /** Go-live testing is switched on. Even then, its column shows only while something is in it. */
  testing: boolean;
}

function Board({ designs, signs, testing }: BoardProps) {
  const columns = COLUMNS.map((each) => ({
    ...each,
    cards: designs.filter(({ column }) => column === each.id),
  })).filter(({ id, cards }) => id !== "testing" || (testing && cards.length > 0));
  return (
    <div className="board">
      {columns.map(({ id, label, cards }) => (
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
      ))}
    </div>
  );
}

function Card({ design, signs }: { design: DesignSummary; signs: boolean }) {
  const { review, openFindings, stuck, days, column } = design;
  const { badge } = standing(design, signs);
  const signed = column === "signed";
  return (
    <a
      className={stuck ? "board-card stuck" : "board-card"}
      href={href("designs", design.id)}
      title={stuck?.reason}
    >
      <small>
        {design.team.name}
        {design.aiSystem && " · AI system"}
      </small>
      <b>{design.name}</b>
      {stuck && stuck.kind !== "slow" && <p>{stuck.reason}</p>}
      <span className="board-badges">
        {review?.status === "stopped" ? (
          <Badge tone="bad">Stopped</Badge>
        ) : (
          review && !signed && <Badge tone={badge.tone}>{badge.says}</Badge>
        )}
        {openFindings > 0 && <Badge>{count(openFindings, "open finding")}</Badge>}
      </span>
      <span className="board-foot">
        <Who design={design} signs={signs} />
        <span className={stuck ? "board-late" : undefined}>
          {signed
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

/** Who has it now: the agents by name, or the person whose turn it is. */
function Who({ design: { who, team }, signs }: { design: DesignSummary; signs: boolean }) {
  if (who.turn === "agents") {
    return (
      <span className="board-who">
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
    <span className="board-who">
      <PersonIcon signs={who.turn === "named-architect"} />
      {person}
    </span>
  );
}

import {
  Button,
  EmptyState,
  ErrorNotice,
  Loading,
  PageHeader,
  Select,
  Skeleton,
  Toast,
} from "@arch-desk/ui";
import { useState } from "react";
import type { DesignSummary, Me } from "../api";
import { AgentIcon } from "../components/AgentIcon";
import { IdeasWaiting } from "../components/IdeasWaiting";
import { LoadReview } from "../components/LoadReview";
import { PersonIcon } from "../components/PersonIcon";
import { isMoving } from "../design-words";
import type { PageProps } from "../menu";
import { byPriority, Due, findingsOf, RiskBadge } from "../review-words";
import { href } from "../route";
import { useChange, useLoaded } from "../use-loaded";
import { usePoll } from "../use-poll";
import { day } from "../when";
import { DesignPage } from "./DesignPage";
import { agentLabel } from "./design/words";
import "./DecisionsPage.css";
import "./DesignsPage.css";

/** Where a design is, in the words of the tabs and the rows. */
type State =
  | "decide"
  | "reviewing"
  | "interrupted"
  | "changes"
  | "incomplete"
  | "waiting"
  | "done"
  | "rejected";

function stateOf({ review, missing }: DesignSummary): State {
  switch (review?.status) {
    case undefined:
      return missing.length ? "incomplete" : "waiting";
    case "queued":
    case "running":
      return "reviewing";
    case "stopped":
      return "interrupted";
    case "drafted":
      return "decide";
    case "sent-back":
      return "changes";
    case "signed":
      return "done";
    case "rejected":
      return "rejected";
  }
}
const SAYS: Record<State, string> = {
  decide: "Awaiting your decision",
  interrupted: "Review interrupted",
  reviewing: "AI review in progress",
  changes: "Changes requested",
  incomplete: "Information needed",
  waiting: "Waiting for standards",
  done: "Approved",
  rejected: "Rejected",
};
/** The order they need this person in. */
const STATES = Object.keys(SAYS) as State[];
/** These tabs are only there while a design is in that state. */
const RARE: readonly State[] = ["interrupted", "incomplete", "waiting", "rejected"];

/** The five AI reviewers, in the order every page names them. */
const REVIEWERS = ["enterprise", "domain", "solution", "security", "chief"].map(
  (each) => `${each}-architect`,
);

const SORTS = {
  priority: "Priority",
  risk: "Risk",
  due: "Deadline",
  submitted: "Submission date",
  activity: "Last activity",
} as const;
type Sort = keyof typeof SORTS;
const risk = ({ serious: { high, medium } }: DesignSummary) => high * 1000 + medium;
const COMPARE: Record<Sort, (a: DesignSummary, b: DesignSummary) => number> = {
  priority: (a, b) => STATES.indexOf(stateOf(a)) - STATES.indexOf(stateOf(b)) || byPriority(a, b),
  risk: (a, b) => risk(b) - risk(a) || byPriority(a, b),
  // The ones with no date come last.
  due: (a, b) => (a.dueOn ?? "9").localeCompare(b.dueOn ?? "9") || byPriority(a, b),
  submitted: (a, b) => b.submittedAt.localeCompare(a.submittedAt),
  activity: (a, b) => b.updatedAt.localeCompare(a.updatedAt),
};

/** Every design, by where it is. #/designs/<id> is one design's own page. */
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
  const [says, setSays] = useState<string | null>(null);
  const retry = useChange();
  usePoll(reload, designs?.some(isMoving) ?? false);
  return (
    <>
      <PageHeader
        title="Reviews"
        line="What you're assessing and deciding, the most urgent first."
        actions={
          me.can.includes("reviews.load") &&
          me.features.includes("saved-reviews") && (
            <Button
              variant="secondary"
              title="Bring in a review that a coding agent finished outside arch-desk"
              onClick={() => {
                setLoading(true);
              }}
            >
              Import a completed review
            </Button>
          )
        }
      />
      <IdeasWaiting api={api} me={me} />
      {retry.error && <ErrorNotice>{retry.error}</ErrorNotice>}
      {error ? (
        <ErrorNotice>{error}</ErrorNotice>
      ) : !designs ? (
        <>
          <Loading>Loading the designs…</Loading>
          <Skeleton rows={5} />
        </>
      ) : !designs.length ? (
        <EmptyState title="No designs yet.">
          Each one shows here once a requester submits it.
        </EmptyState>
      ) : (
        <Reviews
          designs={designs}
          me={me}
          busy={retry.busy}
          onRetry={(design) =>
            void retry.run(async () => {
              await api.review.carryOn(design.id);
              setSays(`The review of ${design.name} has started again.`);
              await reload();
            })
          }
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
      <Toast
        message={says}
        onClose={() => {
          setSays(null);
        }}
      />
    </>
  );
}

/** This many can be seen at once, so there's nothing to filter or sort. */
const FEW = 3;

interface ReviewsProps {
  designs: readonly DesignSummary[];
  me: Me;
  busy: boolean;
  onRetry: (design: DesignSummary) => void;
}

function Reviews({ designs, me, busy, onRetry }: ReviewsProps) {
  const [state, setState] = useState<State | "all">("all");
  const [sort, setSort] = useState<Sort>("priority");
  const [team, setTeam] = useState("");
  const [reviewer, setReviewer] = useState("");
  const [architect, setArchitect] = useState("");
  const signs = me.can.includes("decisions.decide");
  const sayOf = (each: State) =>
    each === "decide" && !signs ? "Awaiting a reviewer's decision" : SAYS[each];

  // The tabs count what the filters leave, so a number is always how many rows it opens.
  const left = designs.filter(
    (each) =>
      (!team || each.team.id === team) &&
      (!reviewer || each.reviewers.includes(reviewer)) &&
      (!architect || each.team.architect === architect),
  );
  const tabs = (["all", ...STATES] as const).flatMap((id) => {
    const n = left.filter((each) => id === "all" || stateOf(each) === id).length;
    return id !== "all" && !n && id !== state && RARE.includes(id) ? [] : [{ id, n }];
  });
  const rows = left
    .filter((each) => state === "all" || stateOf(each) === state)
    .sort(COMPARE[sort]);
  const teams = [...new Map(designs.map((each) => [each.team.id, each.team.name]))];
  const architects = [...new Set(designs.flatMap((each) => each.team.architect ?? []))];
  const narrowed = Boolean(team || reviewer || architect);
  const clear = () => {
    setTeam("");
    setReviewer("");
    setArchitect("");
  };
  return (
    <>
      <div className="register-tabs review-tabs" role="group" aria-label="Review status">
        {tabs.map(({ id, n }) => (
          <button
            key={id}
            type="button"
            className="tab"
            aria-pressed={id === state}
            onClick={() => {
              setState(id);
            }}
          >
            {id === "all" ? "All" : sayOf(id)}
            <span className="register-count">{n}</span>
          </button>
        ))}
      </div>
      {designs.length > FEW && (
        <div className="review-picks">
          <Pick label="Business domain" any="All business domains" value={team} onChange={setTeam}>
            {teams}
          </Pick>
          <Pick label="AI reviewer" any="All AI reviewers" value={reviewer} onChange={setReviewer}>
            {REVIEWERS.map((each) => [each, agentLabel(each)])}
          </Pick>
          <Pick
            label="Assigned reviewer"
            any="All reviewers"
            value={architect}
            onChange={setArchitect}
          >
            {architects.map((each) => [each, each])}
          </Pick>
          <label className="review-sort">
            Sort by
            <Select
              value={sort}
              onChange={(event) => {
                setSort(event.target.value as Sort);
              }}
            >
              {Object.entries(SORTS).map(([id, says]) => (
                <option key={id} value={id}>
                  {says}
                </option>
              ))}
            </Select>
          </label>
        </div>
      )}
      {rows.length ? (
        <div className="review-rows">
          <table className="rows-table reviews" aria-label="Reviews">
            <thead>
              <tr>
                <th scope="col">Risk</th>
                <th scope="col">Design</th>
                <th scope="col">Findings</th>
                <th scope="col">Assigned to</th>
                <th scope="col">Due</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((each) => (
                <Row
                  key={each.id}
                  design={each}
                  me={me}
                  says={sayOf(stateOf(each))}
                  busy={busy}
                  onRetry={me.can.includes("reviews.carry-on") ? onRetry : undefined}
                />
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <EmptyState
          title="No designs match."
          action={
            narrowed && (
              <Button variant="secondary" onClick={clear}>
                Clear the filters
              </Button>
            )
          }
        >
          {state === "decide" && !narrowed
            ? "A design shows here once its AI review has finished."
            : "The other lists have the rest."}
        </EmptyState>
      )}
    </>
  );
}

interface PickProps {
  label: string;
  any: string;
  value: string;
  onChange: (value: string) => void;
  /** Each choice's value, and its words. */
  children: readonly (readonly [string, string])[];
}
const Pick = ({ label, any, value, onChange, children }: PickProps) => (
  <Select
    aria-label={label}
    value={value}
    onChange={(event) => {
      onChange(event.target.value);
    }}
  >
    <option value="">{any}</option>
    {children.map(([id, says]) => (
      <option key={id} value={id}>
        {says}
      </option>
    ))}
  </Select>
);

interface RowProps {
  design: DesignSummary;
  me: Me;
  /** The state it's in. */
  says: string;
  busy: boolean;
  onRetry: ReviewsProps["onRetry"] | undefined;
}

function Row({ design, me, says, busy, onRetry }: RowProps) {
  const state = stateOf(design);
  // Only a finished AI review says anything about risk. One that failed doesn't.
  const decided = state === "done" || state === "rejected";
  const assessed = decided || state === "decide" || state === "changes";
  return (
    <tr>
      <td>{assessed ? <RiskBadge design={design} /> : <small>Not assessed</small>}</td>
      <th scope="row">
        <a className="row-link" href={href("designs", design.id)}>
          {design.name}
        </a>
        <small>
          {design.id} · {design.team.name} · Version {design.version} · {design.submittedBy.name}
        </small>
      </th>
      <td>
        <div className="review-found">
          <span>
            {assessed
              ? findingsOf(design)
              : state === "reviewing"
                ? design.who.says
                : (design.stuck?.reason ?? design.who.says)}
            <small>{says}</small>
          </span>
          {state === "interrupted" && onRetry && (
            <Button
              variant="secondary"
              small
              disabled={busy}
              aria-label={`Retry the review of ${design.name}`}
              onClick={() => {
                onRetry(design);
              }}
            >
              Retry
            </Button>
          )}
        </div>
      </td>
      <td>
        <Assigned design={design} me={me} />
      </td>
      <td>
        {design.dueOn ? (
          <Due design={design} />
        ) : (
          <small>{decided ? `Decided ${day(design.since)}` : "Not set"}</small>
        )}
      </td>
    </tr>
  );
}

/** Who has it now: the AI reviewers at work, the reviewer it's assigned to, or its team. */
function Assigned({ design: { who, team }, me }: { design: DesignSummary; me: Me }) {
  if (who.turn === "agents") {
    return (
      <span className="review-who">
        {who.agents.map((name) => (
          <AgentIcon key={name} agent={name} />
        ))}
        {who.agents.length === 1 ? agentLabel(who.agents[0] ?? "") : "AI reviewers"}
      </span>
    );
  }
  const architect = team.architect
    ? `${team.architect}${team.architect === me.name ? " (you)" : ""}`
    : "Any reviewer";
  const person = {
    "project-team": team.name,
    "named-architect": architect,
    "rules-owner": "Standards owner",
    nobody: architect,
  }[who.turn];
  return (
    <span className="review-who">
      <PersonIcon signs={who.turn === "named-architect" || who.turn === "nobody"} />
      {person}
    </span>
  );
}

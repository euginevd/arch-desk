import { EmptyState, ErrorNotice, Loading, PageHeader, Skeleton, StatusBadge } from "@arch-desk/ui";
import type { GoLiveRow, OldReview } from "../api";
import { ListHead, type Work, WorkRows } from "../components/WorkRows";
import type { PageProps } from "../menu";
import { href } from "../route";
import { useLoaded } from "../use-loaded";
import { usePoll } from "../use-poll";
import { ago, day } from "../when";
import "./go-live/go-live.css";
import { GoLiveReview } from "./go-live/GoLiveReview";
import { OldReviewPage } from "./go-live/OldReviewPage";
import { REVIEW_STATUS, RESULT, stepOf, STEPS, toneOf } from "./go-live/words";

/**
 * Every signed design's system on its way to going live. #/go-live/<design> is one system's review,
 * and #/go-live/<design>/<review> an earlier one. The requester's is the same page, at
 * #/requests/<design>/go-live.
 */
export function GoLivePage(props: PageProps) {
  const [first, second] = props.path;
  if (first === "reviews" && second) return <OldReviewPage key={second} {...props} id={second} />;
  if (first) {
    return (
      <GoLiveReview
        key={props.path.join(" ")}
        {...props}
        design={first}
        review={second ?? null}
        base={["go-live", first]}
      />
    );
  }
  return <Board {...props} />;
}

function Board({ api }: PageProps) {
  const { data: board, error, reload } = useLoaded(api.testing.board);
  const working = board?.rows.some(({ stage }) => stage.waitingOn === "agents") ?? false;
  usePoll(reload, working);
  const waiting = board?.rows.filter(({ stage }) => stage.waitingOn === "architect") ?? [];
  const others = board?.rows.filter(({ stage }) => stage.waitingOn !== "architect") ?? [];
  return (
    <>
      <PageHeader
        title="AI testing"
        line="A light first test of what was built. It doesn't replace penetration testing, vulnerability management or cloud security tools."
      />
      {error ? (
        <ErrorNotice>{error}</ErrorNotice>
      ) : !board ? (
        <>
          <Loading>Loading the systems…</Loading>
          <Skeleton rows={5} />
        </>
      ) : !board.rows.length && !board.old.length ? (
        <EmptyState title="Nothing to test yet.">
          An AI system shows here once its design is signed.
        </EmptyState>
      ) : (
        <>
          {waiting.length > 0 && (
            <>
              <ListHead title="Waiting on you" waiting={waiting.length} />
              <WorkRows label="Waiting on you" rows={waiting.map(goLiveRow)} firstUp />
            </>
          )}
          {others.length > 0 && (
            <>
              <ListHead title={waiting.length ? "Everything else" : "Every system"} />
              <WorkRows label="Every other system" rows={others.map(goLiveRow)} />
            </>
          )}
          <Before old={board.old} />
        </>
      )}
    </>
  );
}

const HAS_IT = { architect: "Reviewer", agents: "AI agents" };

/** One system as a row. Home shows the same one. */
export function goLiveRow({ design, stage, since, decision }: GoLiveRow): Work {
  const at = stepOf(stage);
  const over = at >= STEPS.length;
  const who =
    stage.waitingOn === "team"
      ? design.team
      : stage.waitingOn
        ? HAS_IT[stage.waitingOn]
        : (decision?.id ?? "Reviewer");
  return {
    key: `go-live ${design.id}`,
    href: href("go-live", design.id),
    id: design.id,
    title: design.name,
    sub: `${design.team}, version ${String(design.version)}`,
    why: stage.says,
    by: `${who}, ${ago(since).toLowerCase()}`,
    badge: {
      tone: toneOf(stage),
      says:
        stage.key === "live"
          ? "Cleared"
          : stage.key === "no-go" || stage.key === "new-version"
            ? "No-go"
            : stage.waitingOn === "agents"
              ? "Working"
              : stage.key === "sign"
                ? "Sign"
                : (STEPS[at] ?? ""),
    },
    stage: <Strip at={at} bad={over && stage.key !== "live"} />,
  };
}

/** How many of the six steps are done. The words beside it say which one it's at. */
function Strip({ at, bad }: { at: number; bad: boolean }) {
  return (
    <span className="strip" aria-hidden="true">
      {STEPS.map((step, i) => (
        <i
          key={step}
          className={bad ? "strip-stopped" : i < at ? "strip-done" : i === at ? "strip-now" : ""}
        />
      ))}
    </span>
  );
}

/** Reviews from before go-live started from a signed design. They open, and nothing changes. */
function Before({ old }: { old: readonly OldReview[] }) {
  if (!old.length) return null;
  return (
    <details className="gl-before">
      <summary>Reviews from before signed designs ({old.length})</summary>
      <ul>
        {old.map((each) => {
          const { status, says } = REVIEW_STATUS[each.status];
          return (
            <li key={each.id}>
              <a href={href("go-live", "reviews", each.id)}>{each.system}</a>
              <small>{day(each.createdAt)}</small>
              {each.result ? (
                <StatusBadge status={each.result}>{RESULT[each.result]}</StatusBadge>
              ) : (
                <StatusBadge status={status}>{says}</StatusBadge>
              )}
            </li>
          );
        })}
      </ul>
    </details>
  );
}

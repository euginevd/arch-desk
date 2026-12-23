import { EmptyState, StatusBadge } from "@arch-desk/ui";
import type { GoLivePageBody } from "../../api";
import { href } from "../../route";
import { at } from "../design/words";
import { REVIEW_STATUS, RESULT } from "./words";

/** Every review of this system, newest first, and which decision replaced which. */
export function HistoryTab({ page, base }: { page: GoLivePageBody; base: readonly string[] }) {
  const { history, review } = page;
  if (!history.length) {
    return <EmptyState title="No reviews yet.">Each one is kept here.</EmptyState>;
  }
  return (
    <ol className="gl-history" aria-label="Every review">
      {history.map(({ id, status, designVersion, startedAt, decision }) => {
        const known = REVIEW_STATUS[status];
        const words = decision ? decision.id : "Review";
        return (
          <li key={id} className={decision?.replacedBy ? "replaced" : undefined}>
            <div>
              <h3>{id === review?.review.id ? words : <a href={href(...base, id)}>{words}</a>}</h3>
              <small>
                {decision
                  ? `${decision.signedBy}, ${at(decision.signedAt)}`
                  : `Started ${at(startedAt)}`}
                {designVersion !== null && `. Design version ${String(designVersion)}`}
                {decision?.replacedBy && `. Replaced by ${decision.replacedBy}`}
              </small>
            </div>
            {decision ? (
              <StatusBadge status={decision.result}>{RESULT[decision.result]}</StatusBadge>
            ) : (
              <StatusBadge status={known.status}>{known.says}</StatusBadge>
            )}
          </li>
        );
      })}
    </ol>
  );
}

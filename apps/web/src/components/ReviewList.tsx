import type { Review } from "../api";
import { STATUS_LABEL } from "./ReviewView";

const when = new Intl.DateTimeFormat("en-AU", {
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
});

const DECISION: Record<string, string> = {
  go: "Go",
  "go-with-conditions": "Go with conditions",
  "no-go": "No-go",
};

/** The latest reviews, each linking to its timeline. */
export function ReviewList({
  reviews,
  href,
  showOrg,
}: {
  reviews: readonly Review[];
  href: (id: string) => string;
  showOrg?: (orgId: string) => string;
}) {
  if (reviews.length === 0) return <p className="log-empty">No reviews yet.</p>;
  return (
    <div className="table-card">
      <table className="table reviews-table">
        <caption className="visually-hidden">Reviews</caption>
        <thead>
          <tr>
            <th scope="col">System</th>
            {showOrg && <th scope="col">Customer</th>}
            <th scope="col">Status</th>
            <th scope="col">Proposed decision</th>
            <th scope="col">Started</th>
          </tr>
        </thead>
        <tbody>
          {reviews.map((review) => (
            <tr key={review.id}>
              <th scope="row">
                <a href={href(review.id)}>{review.systemName ?? review.systemId}</a>
              </th>
              {showOrg && <td>{showOrg(review.orgId)}</td>}
              <td>
                <span className={`status-pill status-${review.status}`}>
                  {STATUS_LABEL[review.status]}
                </span>
              </td>
              <td>{review.proposed ? DECISION[review.proposed.result] : "None yet"}</td>
              <td>{when.format(new Date(review.createdAt))}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

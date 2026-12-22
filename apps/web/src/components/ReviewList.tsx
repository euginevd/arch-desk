import { EmptyState, StatusBadge, Table } from "@arch-desk/ui";
import type { Review } from "../api";
import { REVIEW_STATUS, STATUS_LABEL } from "./ReviewView";

const when = new Intl.DateTimeFormat("en-AU", {
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
});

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
  if (reviews.length === 0) return <EmptyState title="No reviews yet." />;
  return (
    <Table label="Reviews">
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
              <StatusBadge status={REVIEW_STATUS[review.status]}>
                {STATUS_LABEL[review.status]}
              </StatusBadge>
            </td>
            <td>
              {review.proposed ? <StatusBadge status={review.proposed.result} /> : "None yet"}
            </td>
            <td>{when.format(new Date(review.createdAt))}</td>
          </tr>
        ))}
      </tbody>
    </Table>
  );
}

import { EmptyState, ErrorNotice, StatusBadge, Table } from "@arch-desk/ui";
import { packUrl } from "../../api";
import type { PageProps } from "../../menu";
import { href } from "../../route";
import { useLoaded } from "../../use-loaded";
import { day } from "../../when";
import { TestingHeader } from "./TestingHeader";

/** Evidence: each signed review's evidence pack, with the hash recorded at sign-off. */
export function EvidencePart({ api, me }: PageProps) {
  const { data: rows, error } = useLoaded(api.testing.packs);
  return (
    <>
      <TestingHeader
        me={me}
        part="evidence"
        line="The signed evidence pack for each review. Check a copy against the hash recorded when it was signed."
      />
      {error && <ErrorNotice>{error}</ErrorNotice>}
      {rows?.length === 0 && <EmptyState title="No signed reviews yet." />}
      {rows && rows.length > 0 && (
        <Table label="Evidence packs">
          <thead>
            <tr>
              <th scope="col">System</th>
              <th scope="col">Decision</th>
              <th scope="col">Signed</th>
              <th scope="col">Pack</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((each) => (
              <tr key={each.reviewId}>
                <td>
                  <a href={href("testing", "reviews", each.reviewId)}>
                    {each.systemName ?? each.systemId}
                  </a>
                </td>
                <td>
                  <StatusBadge status={each.result} />
                </td>
                <td>
                  {day(each.signedAt)}
                  <span className="threat-reason">{each.signedBy}</span>
                </td>
                <td>
                  <a href={packUrl(each.reviewId)} download>
                    Download
                  </a>
                  <span className="threat-reason pack-hash" title={each.sha256}>
                    SHA-256 <code>{each.sha256.slice(0, 16)}…</code>
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </>
  );
}

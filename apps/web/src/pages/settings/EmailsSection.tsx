import { useState } from "react";
import { Badge, Button, ErrorNotice, Loading, Notice, Table } from "@arch-desk/ui";
import type { Email, Emails } from "../../api";
import type { PageProps } from "../../menu";
import { useLoaded } from "../../use-loaded";
import { when } from "../../when";
import "./emails.css";

const KIND: Record<Email["kind"], string> = {
  "to-decide": "Ready for a decision",
  "handed-over": "Handed over",
  changes: "Changes requested",
  decided: "Decided",
  message: "New message",
  "condition-due": "Condition due soon",
  "exception-due": "Exception ending soon",
  "request-sent": "Request to back",
  "request-message": "Message about a request",
  "request-decided": "Request answered",
  "request-joined": "Someone joined a request",
  "request-withdrawn": "Request withdrawn",
  "case-ready": "Business case to write",
  "case-sent": "Business case to sign",
  "case-returned": "Business case sent back",
  "case-signed": "Business case signed",
  "project-ready": "Project to set up",
  "design-ready": "Ready to design",
  "build-ready": "Ready to build",
  "build-changed": "Something changed in the build",
  "build-answered": "Change answered",
  "results-ready": "Test results to accept",
  "went-live": "Gone live",
  "benefits-due": "Benefits to check",
};
const STATUS = {
  waiting: { tone: "info", says: "Waiting" },
  sent: { tone: "good", says: "Sent" },
  "not-sent": { tone: undefined, says: "Not sent" },
  failed: { tone: "bad", says: "Failed" },
} as const;
const WHY: Record<NonNullable<Email["why"]>, string> = {
  demo: "This is a demo",
  "no-server": "No mail server was set up",
  "switched-off": "They turned emails off",
  "no-access": "They can't open it now",
};

/** How many show at first, under the rest of Workspace. */
const FIRST = 4;

/** What happens to an email on this server. */
function Leaves({ unsent, onlyTo }: Pick<Emails, "unsent" | "onlyTo">) {
  if (unsent === "demo") {
    return <Notice tone="info">This is a demo, so no email leaves it. Open one to read it.</Notice>;
  }
  if (unsent === "no-server") {
    return (
      <Notice tone="warn">
        No mail server is set up, so no email is sent. It&apos;s set in this install&apos;s settings
        file.
      </Notice>
    );
  }
  return onlyTo ? <Notice tone="info">Every email goes to {onlyTo} instead.</Notice> : null;
}

/** Each email about a design or a request, and how it went. It's the last part of #/settings/workspace. */
export function EmailsSection({ api }: PageProps) {
  const { data, error } = useLoaded(api.settings.emails);
  const [all, setAll] = useState(false);
  if (error) return <ErrorNotice>{error}</ErrorNotice>;
  if (!data) return <Loading>Loading the emails…</Loading>;
  return (
    <>
      <Leaves {...data} />
      {data.emails.length === 0 ? (
        <p className="muted">
          None yet. One is made when a design or a request needs someone, or something is said or
          decided about it.
        </p>
      ) : (
        <Table label="Every email" stacks className="emails">
          <thead>
            <tr>
              <th scope="col">To</th>
              <th scope="col">About</th>
              <th scope="col">When</th>
              <th scope="col">Status</th>
            </tr>
          </thead>
          <tbody>
            {(all ? data.emails : data.emails.slice(0, FIRST)).map(
              ({ id, to, kind, design, at, status, why, letter }) => (
                <tr key={id}>
                  <td data-label="To">
                    <b>{to.name}</b>
                    <small>{to.email}</small>
                  </td>
                  <td data-label="About">
                    {letter ? (
                      <details>
                        <summary>{letter.subject}</summary>
                        <p>{letter.text}</p>
                      </details>
                    ) : (
                      <>
                        {KIND[kind]}
                        <small>{design}</small>
                      </>
                    )}
                  </td>
                  <td data-label="When">{when(at)}</td>
                  <td data-label="Status">
                    <Badge tone={STATUS[status].tone}>{STATUS[status].says}</Badge>
                    {/* In a demo it's the same for all of them, and the page has said so. */}
                    {why && why !== data.unsent && <small>{WHY[why]}</small>}
                  </td>
                </tr>
              ),
            )}
          </tbody>
        </Table>
      )}
      {!all && data.emails.length > FIRST && (
        <Button
          variant="secondary"
          className="emails-older"
          onClick={() => {
            setAll(true);
          }}
        >
          Show older
        </Button>
      )}
    </>
  );
}

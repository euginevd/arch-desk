import {
  EmptyState,
  ErrorNotice,
  Loading,
  Notice,
  PageHeader,
  StatusBadge,
  TabPanel,
  Tabs,
} from "@arch-desk/ui";
import { ArrowLeft } from "lucide-react";
import { useCallback, useState } from "react";
import { packUrl } from "../../api";
import type { PageProps } from "../../menu";
import { href } from "../../route";
import { useLoaded } from "../../use-loaded";
import { whenSaid } from "../../when";
import "../design/design.css";
import { AgentsTab } from "./AgentsTab";
import { ControlsTab } from "./ControlsTab";
import { FindingCards } from "./FindingCards";
import { REVIEW_STATUS, RESULT } from "./words";

type Tab = "findings" | "controls" | "agents";
const nothing = () => undefined;

/** A review from before go-live started from a signed design. It's kept to read. */
export function OldReviewPage({ api, id }: PageProps & { id: string }) {
  const load = useCallback(() => api.testing.review(id), [api, id]);
  const { data: body, error } = useLoaded(load);
  const [tab, setTab] = useState<Tab>("findings");
  const back = (
    <a className="crumb" href={href("go-live")}>
      <ArrowLeft size={15} strokeWidth={1.75} aria-hidden="true" />
      Back to AI testing
    </a>
  );
  if (!body?.working) {
    return (
      <>
        {back}
        <PageHeader title="An earlier review" />
        {error ? (
          <ErrorNotice>{error}</ErrorNotice>
        ) : body ? (
          <EmptyState title="There's nothing here for you." />
        ) : (
          <Loading>Opening the review…</Loading>
        )}
      </>
    );
  }
  const { review, findings, working } = body;
  const { signoff } = review;
  const { status, says } = REVIEW_STATUS[review.status];
  return (
    <>
      {back}
      <PageHeader
        eyebrow="AI testing"
        title={review.systemName ?? "A system"}
        actions={
          signoff ? (
            <StatusBadge status={signoff.result}>{RESULT[signoff.result]}</StatusBadge>
          ) : (
            <StatusBadge status={status}>{says}</StatusBadge>
          )
        }
      />
      <Notice tone="info">
        This is from before go-live reviews started from a signed design. It&apos;s kept as it was.{" "}
        {signoff && (
          <>
            {signoff.signedBy.name} signed it, {whenSaid(signoff.signedAt)}.{" "}
            <a href={packUrl(id)} download>
              Download the evidence pack
            </a>
            .
          </>
        )}
      </Notice>
      {signoff && <p className="gl-old-reasons">{signoff.reasons}</p>}
      <div className="design-evidence">
        <Tabs
          label="The evidence"
          tabs={[
            { id: "findings", label: "Findings", count: findings.length },
            { id: "controls", label: "Controls" },
            { id: "agents", label: "Agents' work" },
          ]}
          current={tab}
          onChange={setTab}
        />
        <TabPanel id={tab}>
          {tab === "findings" && (
            <FindingCards
              body={body}
              stage={{ key: "sign", waitingOn: null, says: "" }}
              onOpen={nothing}
            />
          )}
          {tab === "controls" && (
            <ControlsTab controls={working.controls} findings={findings} onOpen={nothing} />
          )}
          {tab === "agents" && (
            <AgentsTab api={api.testing} review={review} events={working.events} />
          )}
        </TabPanel>
      </div>
    </>
  );
}

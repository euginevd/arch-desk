import {
  Badge,
  EmptyState,
  ErrorNotice,
  Loading,
  Notice,
  PageHeader,
  Skeleton,
  Steps,
  TabPanel,
  Tabs,
  Toast,
} from "@arch-desk/ui";
import { ArrowLeft } from "lucide-react";
import { type ReactNode, useState } from "react";
import type { GoLiveFinding, GoLivePageBody } from "../../api";
import { NextForYou } from "../../components/NextForYou";
import type { PageProps } from "../../menu";
import { href } from "../../route";
import { useChange } from "../../use-loaded";
import { day } from "../../when";
import "../design/design.css";
import { AgentsTab } from "./AgentsTab";
import { ConnectDialog } from "./ConnectDialog";
import { ControlsTab } from "./ControlsTab";
import { Decision } from "./Decision";
import { FindingCards } from "./FindingCards";
import { FindingDrawer } from "./FindingDrawer";
import "./go-live.css";
import { HistoryTab } from "./HistoryTab";
import { SuppliersTab } from "./SuppliersTab";
import { SystemTab } from "./SystemTab";
import { TestsTab } from "./TestsTab";
import { useGoLive } from "./use-go-live";
import { hostOf, type May, mayDo, stepOf, STEPS, toneOf } from "./words";

type Tab = "findings" | "tests" | "controls" | "suppliers" | "agents" | "system" | "history";

/** What's worth seeing first at each stage, until the person picks a tab. */
function firstTab({ stage, review }: GoLivePageBody): Tab {
  if (!review || ["connect", "approve-endpoint", "start"].includes(stage.key)) return "system";
  if (!review.working) return "findings";
  if (stage.key === "running") return "agents";
  return stage.key === "plan" ? "tests" : "findings";
}

const WAITS = { architect: "Reviewer", agents: "AI agents" };

interface GoLiveReviewProps extends PageProps {
  design: string;
  /** An earlier review to read, or null for the latest. */
  review: string | null;
  /** The address of this page, in the portal that's open. */
  base: readonly string[];
}

/** One system, from its signed design to its go-live decision. Both portals show this page. */
export function GoLiveReview({ api, me, design, review, base }: GoLiveReviewProps) {
  const { page, error, reload } = useGoLive(api.testing, design, review);
  const [picked, setPicked] = useState<Tab | null>(null);
  const [opened, setOpened] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  /** They've signed it on this visit. */
  const [over, setOver] = useState(false);
  const change = useChange();
  const requester = base[0] === "requests";
  const back = (
    <a className="crumb" href={requester ? href("requests", design) : href("go-live")}>
      <ArrowLeft size={15} strokeWidth={1.75} aria-hidden="true" />
      {requester ? "Back to the design" : "Back to AI testing"}
    </a>
  );
  if (!page) {
    return (
      <>
        {back}
        <PageHeader title="AI testing" />
        {error ? (
          <ErrorNotice>{error}</ErrorNotice>
        ) : (
          <>
            <Loading>Opening the review…</Loading>
            <Skeleton rows={6} />
          </>
        )}
      </>
    );
  }

  const may = mayDo(page, me);
  const { stage, system, latest } = page;
  const body = page.review;
  const working = body?.working ?? null;
  const findings = body?.findings ?? [];
  const finding = findings.find((each) => each.id === opened);
  const open = (each: GoLiveFinding) => {
    setOpened(each.id);
  };
  const done = async (words: string) => {
    setSaid(words);
    await reload();
  };
  /** One change, then the page as it now stands. */
  const act = (work: () => Promise<unknown>, words: string) =>
    change.run(async () => {
      await work();
      // The next stage opens on what it needs, not on what the last one did.
      setPicked(null);
      await done(words);
    });
  const tabs: { id: Tab; label: string; count?: number }[] = [
    { id: "findings", label: "Findings", count: findings.length },
    ...(working
      ? ([
          { id: "tests", label: "Tests" },
          { id: "controls", label: "Controls", count: working.controls.length },
          {
            id: "suppliers",
            label: "Suppliers",
            count: working.suppliers?.suppliers.length ?? 0,
          },
          { id: "agents", label: "Agents' work" },
        ] as const)
      : []),
    { id: "system", label: "System" },
    { id: "history", label: "History" },
  ];
  const wanted = picked ?? firstTab(page);
  const tab = tabs.some((each) => each.id === wanted) ? wanted : "findings";
  const decided = body?.review.signoff;
  const steps = latest ? stepOf(stage, body?.review.phase) : STEPS.length;

  return (
    <>
      {back}
      <div className="design-grid">
        <div className="design-main">
          <PageHeader
            eyebrow={`${page.design.team.name} · Go-live`}
            title={page.design.name}
            actions={
              <span className="design-now">
                <Badge tone={latest ? toneOf(stage) : "neutral"}>
                  {latest ? stage.says : "An earlier review"}
                </Badge>
              </span>
            }
          />
          <Facts page={page} may={may} base={base} />
          <Steps label="Where it's up to" steps={STEPS} current={steps} />
          {error && (
            <Notice tone="warn">We lost touch with the server, so this may be out of date.</Notice>
          )}
          {!latest && (
            <Notice tone="info">
              This review is kept as it was. <a href={href(...base)}>See the latest</a>.
            </Notice>
          )}
          {change.error && <ErrorNotice>{change.error}</ErrorNotice>}
          <div className="design-evidence">
            <h2 className="visually-hidden">The evidence</h2>
            <Tabs label="The evidence" tabs={tabs} current={tab} onChange={setPicked} />
            <TabPanel id={tab}>
              {tab === "findings" &&
                (body ? (
                  <FindingCards body={body} stage={stage} onOpen={open} />
                ) : (
                  <EmptyState title="Nothing yet.">
                    Findings show here once the tests have run.
                  </EmptyState>
                ))}
              {tab === "tests" && body && working && (
                <TestsTab
                  body={body}
                  working={working}
                  busy={change.busy}
                  onDecide={
                    may.run && stage.key === "plan"
                      ? (threat, decided) =>
                          change.run(async () => {
                            await api.testing.decideThreat(body.review.id, threat, decided);
                            await reload();
                          })
                      : undefined
                  }
                />
              )}
              {tab === "controls" && working && (
                <ControlsTab controls={working.controls} findings={findings} onOpen={open} />
              )}
              {tab === "suppliers" && working && <SuppliersTab check={working.suppliers} />}
              {tab === "agents" && body && working && (
                <AgentsTab api={api.testing} review={body.review} events={working.events} />
              )}
              {tab === "system" && (
                <SystemTab
                  api={api.testing}
                  page={page}
                  onConnect={
                    may.connect && stage.key !== "running"
                      ? () => {
                          setConnecting(true);
                        }
                      : undefined
                  }
                  onChanged={may.run && !decided ? done : undefined}
                />
              )}
              {tab === "history" && <HistoryTab page={page} base={base} />}
            </TabPanel>
          </div>
        </div>
        <Decision
          onSigned={() => {
            setOver(true);
          }}
          next={over && <NextForYou home={api.home.get} after={design} />}
          api={api.testing}
          page={page}
          me={me}
          may={may}
          busy={change.busy}
          requester={requester}
          act={act}
          onOpen={open}
          onConnect={() => {
            setConnecting(true);
          }}
        />
      </div>
      {finding && body && (
        <FindingDrawer
          key={finding.id}
          api={api.testing}
          page={page}
          body={body}
          finding={finding}
          may={may}
          onClose={() => {
            setOpened(null);
          }}
          onDone={async (words) => {
            await done(words);
            setOpened(null);
          }}
        />
      )}
      {connecting && (
        <ConnectDialog
          api={api.testing}
          design={page.design.id}
          system={system}
          onClose={() => {
            setConnecting(false);
          }}
          onDone={done}
        />
      )}
      <Toast
        message={said}
        onClose={() => {
          setSaid(null);
        }}
      />
    </>
  );
}

function Facts({ page, may, base }: { page: GoLivePageBody; may: May; base: readonly string[] }) {
  const { design, system, stage, latest, review } = page;
  const yours = stage.waitingOn === "team" ? may.fix : stage.waitingOn === "architect" && may.run;
  const tested = review?.review.design;
  const facts: [string, ReactNode][] = [
    [
      "Signed design",
      <a key="design" href={href(base[0] === "requests" ? "requests" : "designs", design.id)}>
        {tested && !latest
          ? `${tested.decisionId}, version ${String(tested.version)}`
          : `${design.record.id}, version ${String(design.record.version)}`}
      </a>,
    ],
    ...(system?.endpoint
      ? ([["Tested at", hostOf(system.endpoint.baseUrl)]] satisfies [string, ReactNode][])
      : []),
    ...(review
      ? ([["Started", day(review.review.createdAt)]] satisfies [string, ReactNode][])
      : []),
    ...(latest && stage.waitingOn
      ? ([
          [
            "Who's next",
            yours ? "You" : stage.waitingOn === "team" ? design.team.name : WAITS[stage.waitingOn],
          ],
        ] satisfies [string, ReactNode][])
      : []),
  ];
  return (
    <dl className="design-facts">
      {facts.map(([name, value]) => (
        <div key={name}>
          <dt>{name}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

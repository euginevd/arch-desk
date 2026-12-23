import { Publish } from "../components/Publish";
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
import { useEffect, useState } from "react";
import type { DesignFinding, DraftsApi, Me, ReviewApi, ReviewedDesign } from "../api";
import type { PageProps } from "../menu";
import { href, useRoute } from "../route";
import { useChange } from "../use-loaded";
import { when } from "../when";
import { AgentLanes } from "./design/AgentLanes";
import "./design/design.css";
import { Decision } from "./design/Decision";
import { DesignText, sectionId } from "./design/DesignText";
import { FindingList } from "./design/FindingList";
import { type Doing, FindingPanel } from "./design/FindingPanel";
import { History } from "./design/History";
import { Messages, type Writing } from "./design/Messages";
import { MissDialog, Misses } from "./design/Misses";
import { UploadDesign } from "../components/UploadDesign";
import { Notices } from "./design/Notices";
import { ChangedSince } from "./design/ChangedSince";
import { NewVersion } from "./design/NewVersion";
import { SignForm } from "./design/SignForm";
import { hasThreats, Threats } from "./design/ThreatModel";
import { useDesign } from "./design/use-design";
import { mayDo, now, progress, sameFinding } from "./design/words";

type Tab = "findings" | "threats" | "design" | "agents" | "messages" | "history";

/** What's worth seeing first, until the person picks a tab. */
function firstTab({ review }: ReviewedDesign): Tab {
  if (!review) return "design";
  return ["queued", "running", "stopped"].includes(review.status) ? "agents" : "findings";
}

/** How many messages there are: written, asked, answered, marked fixed and decided. */
const saidOn = ({ review, decision, messages, comments }: ReviewedDesign) =>
  messages +
  comments +
  (review?.findings ?? []).reduce((n, each) => n + each.questions * 2 + (each.claim ? 1 : 0), 0) +
  (decision?.decided ? 1 : 0);

/**
 * One design, from start to signature. #/designs/<id> is its latest version, and
 * #/designs/<id>/1 is version 1, to read. A finding after either opens it: #/designs/<id>/F-01.
 * #/designs/<id>/messages opens what's been said, at one message when it names one, and
 * #/designs/<id>/comments/<comment> opens the design at that comment. The requester's is the same page, at #/requests/<id>.
 */
export function DesignPage({ api, me, path, onAsk, onRead }: PageProps) {
  const [id = "", ...rest] = path;
  const version = rest[0] && /^[1-9]\d{0,5}$/.test(rest[0]) ? Number(rest[0]) : null;
  const [linked = null, message = null] = rest.slice(version === null ? 0 : 1);
  const base = useRoute().page === "requests" ? "requests" : "designs";
  return (
    <OneVersion
      key={[id, version, linked, message].join(" ")}
      {...{
        api: api.review,
        drafts: api.drafts,
        me,
        id,
        version,
        linked,
        message,
        base,
        onAsk,
        onRead,
      }}
    />
  );
}

interface OneVersionProps {
  api: ReviewApi;
  drafts: DraftsApi;
  me: Me;
  id: string;
  version: number | null;
  /** The finding the address names, which opens with the page. Or "messages" or "comments", for that tab. */
  linked: string | null;
  /** The message or comment the address names. */
  message: string | null;
  /** The page it's under: designs, or requests for the requester. */
  base: string;
  onAsk: PageProps["onAsk"];
  onRead: PageProps["onRead"];
}

function OneVersion(props: OneVersionProps) {
  const { api, drafts, me, id, version, linked, message, base, onAsk, onRead } = props;
  const { page, error, reload } = useDesign(api, id, version);
  const [picked, setPicked] = useState<Tab | null>(
    linked === "messages" ? "messages" : linked === "comments" ? "design" : null,
  );
  const [opened, setOpened] = useState<{ finding: DesignFinding; start?: Doing } | null>(null);
  const [doing, setDoing] = useState<"new-version" | "miss" | null>(null);
  // Kept here, so what someone has written isn't lost when they look at another tab.
  const [writing, setWriting] = useState<Writing>({ words: "", about: null });
  const [said, setSaid] = useState<string | null>(null);
  const change = useChange();
  // Opened once, from the first answer that has it.
  const [follow, setFollow] = useState(linked);
  const named = follow && page?.review?.findings.find((each) => each.id === follow);
  if (named) {
    setFollow(null);
    setOpened({ finding: named });
  }
  /** The version that was the latest when this page opened. */
  const [first, setFirst] = useState<number | null>(null);
  if (page && first === null) setFirst(page.version);
  // The threats' tab can go, when nobody can start one any more.
  const gone = picked === "threats" && page !== null && !hasThreats(page);
  const tab = (gone ? null : picked) ?? (page ? firstTab(page) : "findings");

  const section = tab === "design" ? opened?.finding.section : null;
  useEffect(() => {
    // The part of the design it's about comes into view beside the panel, once the panel
    // has taken focus.
    if (!section) return;
    const frame = requestAnimationFrame(() => {
      document.getElementById(sectionId(section))?.scrollIntoView({ block: "center" });
    });
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [section]);

  const back = (
    <a className="crumb" href={href(base)}>
      <ArrowLeft size={15} strokeWidth={1.75} aria-hidden="true" />
      Back to designs
    </a>
  );
  if (!page) {
    if (error?.missing) {
      return (
        <>
          {back}
          <PageHeader title="There's no design here" />
          <EmptyState title="We can't find that design.">
            It may belong to another team, or the address may be wrong.
          </EmptyState>
        </>
      );
    }
    return (
      <>
        {back}
        <PageHeader title="Design" />
        {error ? (
          <ErrorNotice>{error.message}</ErrorNotice>
        ) : (
          <>
            <Loading>Opening the design…</Loading>
            <Skeleton rows={6} />
          </>
        )}
      </>
    );
  }

  const may = mayDo(page, me);
  // A team can send a new version before anyone decides, so it's said rather than swapped in.
  const newer = version === null && page.version > (first ?? page.version);
  const { review, decision } = page;
  // The panel stays on its finding when the chief architect gives it its number.
  const finding = opened && review?.findings.find((each) => sameFinding(opened.finding, each));
  const { steps, current } = progress(page);
  const { tone, says, next } = now(page, may);
  const rules = me.can.includes("rules.read");
  const open = (each: DesignFinding, start?: Doing) => {
    setOpened({ finding: each, ...(start && { start }) });
  };
  const done = async (words: string) => {
    setSaid(words);
    await reload();
  };
  const finish = async (words: string) => {
    await done(words);
    setDoing(null);
  };
  const close = () => {
    setDoing(null);
  };
  const canMiss =
    may.mark &&
    !page.textDeleted &&
    ["drafted", "sent-back", "signed"].includes(review?.status ?? "");
  const found = review?.findings.length ?? 0;
  const messages = saidOn(page);
  const threats = hasThreats(page);
  const modelled = page.threatModel?.kept?.threats.length ?? 0;
  const tabs: { id: Tab; label: string }[] = [
    { id: "findings", label: found ? `Findings ${String(found)}` : "Findings" },
    ...(threats
      ? [{ id: "threats" as const, label: modelled ? `Threats ${String(modelled)}` : "Threats" }]
      : []),
    { id: "design", label: "Design" },
    { id: "agents", label: "Agents' work" },
    { id: "messages", label: messages ? `Messages ${String(messages)}` : "Messages" },
    { id: "history", label: "History" },
  ];

  return (
    <>
      {back}
      <div className="design-grid">
        <div className="design-main">
          <PageHeader
            eyebrow={`${page.team.name}${page.aiSystem ? " · AI system" : ""}`}
            title={page.name}
            actions={
              <span className="design-now">
                <Badge tone={tone}>{says}</Badge>
                <Publish page={page} />
              </span>
            }
          />
          <p className="visually-hidden" role="status">
            {may.latest && page.who.says}
          </p>
          <dl className="design-facts">
            <div>
              <dt>Sent in by</dt>
              <dd>{page.submittedBy.name}</dd>
            </div>
            <div>
              <dt>Sent in</dt>
              <dd>{when(page.submittedAt)}</dd>
            </div>
            <div>
              <dt>Version</dt>
              <dd>
                {page.shown}
                {page.versions.length > 1 && ` of ${String(page.version)}`}
              </dd>
            </div>
            {review && (
              <div>
                <dt>Checked against</dt>
                <dd>
                  {review.rules.version !== null
                    ? `Published standards, version ${String(review.rules.version)}`
                    : review.rules.source}
                </dd>
              </div>
            )}
            {may.latest && review?.status !== "signed" && (
              <div>
                <dt>Who&apos;s next</dt>
                <dd>{next}</dd>
              </div>
            )}
          </dl>
          <Steps label="Where it's up to" steps={steps} current={current} />
          {error && (
            <Notice tone="warn">We lost touch with the server, so this may be out of date.</Notice>
          )}
          {newer && (
            <Notice tone="warn">
              Version {page.version} came in while you had version {first} open, so this page has
              moved on to it. <a href={href(base, id, String(first))}>See version {first}</a>, which
              is kept as it was.
            </Notice>
          )}
          {!may.latest && (
            <Notice tone="info">
              This is version {page.shown}, kept as it was.{" "}
              <a href={href(base, id)}>See version {page.version}</a>, the latest.
            </Notice>
          )}
          {page.origin?.rulesNote && <Notice tone="warn">{page.origin.rulesNote}</Notice>}
          {page.origin && <Notice tone="info">{page.origin.says}</Notice>}
          {page.notices && <Notices notices={page.notices} />}
          {change.error && <ErrorNotice>{change.error}</ErrorNotice>}

          <div className="design-evidence">
            <h2 className="visually-hidden">The evidence</h2>
            <Tabs label="The evidence" tabs={tabs} current={tab} onChange={setPicked} />
            <TabPanel id={tab}>
              {tab === "findings" && (
                <>
                  <FindingList
                    page={page}
                    rules={rules}
                    onOpen={open}
                    onMissed={
                      canMiss
                        ? () => {
                            setDoing("miss");
                          }
                        : undefined
                    }
                  />
                  {review && <Misses misses={review.misses} />}
                </>
              )}
              {tab === "threats" && <Threats api={api} page={page} onAsked={done} />}
              {tab === "design" && (
                <>
                  <ChangedSince api={api} page={page} />
                  <DesignText
                    page={page}
                    open={finding ?? null}
                    onOpen={open}
                    comments={{ api, may, linked: linked === "comments" ? message : null, onRead }}
                  />
                </>
              )}
              {tab === "agents" && <AgentLanes page={page} onOpen={open} />}
              {tab === "messages" && (
                <Messages
                  api={api}
                  page={page}
                  may={may}
                  base={base}
                  linked={linked === "messages" ? message : null}
                  writing={writing}
                  onWriting={setWriting}
                  onRead={onRead}
                  onStale={reload}
                  onOpen={(each) => {
                    open(each, each.questions ? "ask" : undefined);
                  }}
                />
              )}
              {tab === "history" && <History page={page} base={base} />}
            </TabPanel>
          </div>
        </div>
        <Decision
          page={page}
          may={may}
          busy={change.busy}
          onOpen={open}
          onNewVersion={() => {
            setDoing("new-version");
          }}
          onResolve={
            may.newVersion &&
            page.source.kind !== "repo" &&
            !page.textDeleted &&
            review?.findings.some((each) => each.status === "open")
              ? () =>
                  void change.run(async () => {
                    const opened = await drafts.start({ design: id, fromDesign: true });
                    window.location.assign(href("requester", "draft", opened.id));
                  })
              : undefined
          }
          onAsk={
            me.can.includes("desk.ask")
              ? () => {
                  onAsk(`Why does ${page.name} (${page.id}) stand where it does?`);
                }
              : undefined
          }
          goLive={
            page.aiSystem &&
            may.latest &&
            decision?.status === "signed" &&
            me.features.includes("assurance-team") &&
            me.can.includes("testing.read")
              ? base === "requests"
                ? href(base, id, "go-live")
                : href("go-live", id)
              : undefined
          }
          onCarryOn={() =>
            void change.run(async () => {
              await api.carryOn(id);
              await done("The review carries on");
            })
          }
        >
          {may.decide && decision && (
            <SignForm
              api={api}
              page={page}
              name={me.name}
              onAccept={(each) => {
                open(each, "accept");
              }}
              reload={reload}
              onDecided={async (words) => {
                await done(words);
                // The form has gone, so focus goes to what was decided.
                document.getElementById("verdict")?.focus();
              }}
            />
          )}
        </Decision>
      </div>

      {opened && finding && (
        <FindingPanel
          key={finding.provisional ? "provisional" : finding.id}
          api={api}
          page={page}
          finding={finding}
          may={may}
          start={opened.start}
          rules={rules}
          onShow={
            tab !== "design" && finding.section
              ? () => {
                  setPicked("design");
                }
              : undefined
          }
          onWrite={() => {
            setWriting((was) => ({ ...was, about: finding }));
            setPicked("messages");
            setOpened(null);
          }}
          onClose={() => {
            setOpened(null);
          }}
          onChanged={done}
        />
      )}
      {doing === "new-version" &&
        (page.source.kind === "repo" ? (
          <NewVersion api={api} page={page} onClose={close} onDone={finish} />
        ) : (
          <UploadDesign api={drafts} design={page} onClose={close} />
        ))}
      {doing === "miss" && review && (
        <MissDialog api={api} page={page} reviewId={review.id} onClose={close} onDone={finish} />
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

import { Publish } from "../components/Publish";
import {
  Badge,
  Button,
  ButtonLink,
  EmptyState,
  ErrorNotice,
  Loading,
  Notice,
  PageHeader,
  Skeleton,
  TabPanel,
  Tabs,
  Toast,
} from "@arch-desk/ui";
import { ArrowLeft, ArrowRight, MessageSquare, Undo2, UserRoundPen } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { Api, DesignFinding, DraftsApi, Me, ReviewApi, ReviewedDesign } from "../api";
import { NextForYou } from "../components/NextForYou";
import { Stages } from "../components/Stages";
import { badgeOf, stagesOf } from "../design-words";
import type { PageProps } from "../menu";
import { go, href, useRoute } from "../route";
import { useChange } from "../use-loaded";
import { when } from "../when";
import { AddFinding } from "./design/AddFinding";
import { AgentLanes } from "./design/AgentLanes";
import "./design/design.css";
import { Brief } from "./design/Brief";
import { Decision } from "./design/Decision";
import { FollowedConditions } from "./design/FollowedConditions";
import { DesignText, sectionId } from "./design/DesignText";
import { FindingList } from "./design/FindingList";
import { type Doing, FindingPanel } from "./design/FindingPanel";
import { HandOver } from "./design/HandOver";
import { History } from "./design/History";
import { Messages, type Writing } from "./design/Messages";
import { MissDialog, Misses } from "./design/Misses";
import { UploadDesign } from "../components/UploadDesign";
import { Notices } from "./design/Notices";
import { ChangedSince } from "./design/ChangedSince";
import { Precedents } from "./design/Precedents";
import { Recommendations } from "./design/Recommend";
import { NewVersion } from "./design/NewVersion";
import { SignForm } from "./design/SignForm";
import { hasThreats, Threats } from "./design/ThreatModel";
import { useBrief, useDesign } from "./design/use-design";
import { mayDo, next, sameFinding } from "./design/words";

type Tab = "brief" | "findings" | "threats" | "design" | "agents" | "messages" | "history";

/** What's worth seeing first, until the person picks a tab. */
function firstTab(page: ReviewedDesign, architect: boolean, security: boolean): Tab {
  const { review } = page;
  if (!review) return "design";
  // A threat model that's there to check. Until then the findings come first, for everyone.
  const model = page.threatModel?.kept;
  if (architect && security && !unfinished(page) && model && !model.signed) return "threats";
  if (architect) return "brief";
  return ["queued", "running", "stopped"].includes(review.status) ? "agents" : "findings";
}

/** The agents haven't all finished, so there's nothing to decide yet. */
const unfinished = ({ review }: ReviewedDesign) =>
  ["queued", "running", "stopped"].includes(review?.status ?? "");

/** The design without what belongs to a feature that's off. It's still saved. */
const onlyOn = (page: ReviewedDesign, features: readonly string[]): ReviewedDesign => ({
  ...page,
  ...(!features.includes("threat-models") && { threatModel: null }),
});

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
 * #/designs/<id>/comments/<comment> opens the design at that comment. The requester's is the same
 * page, at #/requests/<id>. A reviewer decides at #/designs/<id>/sign.
 */
export function DesignPage({ api, me, path, onAsk, onRead }: PageProps) {
  const [id = "", ...rest] = path;
  const version = rest[0] && /^[1-9]\d{0,5}$/.test(rest[0]) ? Number(rest[0]) : null;
  const [linked = null, message = null] = rest.slice(version === null ? 0 : 1);
  const base = useRoute().page === "requests" ? "requests" : "designs";
  return (
    <OneVersion
      // Going to sign and back is the same visit, so what's been written stays.
      key={[id, version, ...(linked === "sign" ? [null, null] : [linked, message])].join(" ")}
      {...{
        api: api.review,
        standards: api.rules.standards,
        decisions: api.decisions,
        drafts: api.drafts,
        home: api.home.get,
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
  standards: Api["rules"]["standards"];
  decisions: Api["decisions"];
  drafts: DraftsApi;
  home: Api["home"]["get"];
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
  const {
    api,
    standards,
    decisions,
    drafts,
    home,
    me,
    id,
    version,
    linked,
    message,
    base,
    onAsk,
    onRead,
  } = props;
  const { page: found, error, reload } = useDesign(api, id, version);
  const page = useMemo(() => found && onlyOn(found, me.features), [found, me.features]);
  const [picked, setPicked] = useState<Tab | null>(
    linked === "messages" || linked === "threats"
      ? linked
      : linked === "comments"
        ? "design"
        : null,
  );
  const [opened, setOpened] = useState<{ finding: DesignFinding; start?: Doing } | null>(null);
  const [doing, setDoing] = useState<"new-version" | "miss" | "add" | "hand-over" | null>(null);
  // Kept here, so what someone has written isn't lost when they look at another tab.
  const [writing, setWriting] = useState<Writing>({ words: "", about: null });
  const [said, setSaid] = useState<string | null>(null);
  /** They've signed it, sent it back or handed it over on this visit. */
  const [over, setOver] = useState(false);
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
  const architect = base === "designs";
  const tab =
    (gone ? null : picked) ??
    (page ? firstTab(page, architect, me.specialties.includes("security")) : "findings");
  const brief = useBrief(architect ? api : null, page);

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

  const signing = linked === "sign";
  const back = (
    <a className="crumb" href={signing ? href(base, id) : href(base)}>
      <ArrowLeft size={15} strokeWidth={1.75} aria-hidden="true" />
      {signing ? "Back to the brief" : architect ? "Reviews" : "Back to designs"}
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
  // The panel stays on its finding when the chief reviewer gives it its number.
  const finding = opened && review?.findings.find((each) => sameFinding(opened.finding, each));
  const { tone, says } = badgeOf(page.status, may.decide);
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
    ["drafted", "sent-back", "signed", "rejected"].includes(review?.status ?? "");
  const findings = review?.findings.length ?? 0;
  const messages = saidOn(page);
  const threats = hasThreats(page);
  const modelled = page.threatModel?.kept?.threats.length ?? 0;
  const tabs: { id: Tab; label: string; count?: number }[] = [
    architect
      ? { id: "brief", label: "Brief" }
      : { id: "findings", label: "Findings", count: findings },
    ...(threats ? [{ id: "threats" as const, label: "Threats", count: modelled }] : []),
    { id: "design", label: architect ? "Full design" : "Design" },
    // A reviewer sees the agents at work in the brief, and what each one did in the history.
    ...(architect ? [] : [{ id: "agents" as const, label: "Agents' work" }]),
    { id: "messages", label: "Messages", count: messages },
    { id: "history", label: "History" },
  ];

  const miss = () => {
    setDoing("miss");
  };

  const notes = (
    <>
      {error && (
        <Notice tone="warn">We lost touch with the server, so this may be out of date.</Notice>
      )}
      {newer && (
        <Notice tone="warn">
          Version {page.version} came in while you had version {first} open, so this page has moved
          on to it. <a href={href(base, id, String(first))}>See version {first}</a>, which is kept
          as it was.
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
      {page.notices && (
        <Notices
          notices={page.notices}
          decided={!!page.decision && page.decision.status !== "draft"}
        />
      )}
      {change.error && <ErrorNotice>{change.error}</ErrorNotice>}
    </>
  );
  const panel = (
    <TabPanel id={tab}>
      {tab === "brief" &&
        (unfinished(page) ? (
          <AgentLanes page={page} onOpen={open} />
        ) : (
          <Brief
            page={page}
            changes={brief?.changes ?? null}
            rules={rules}
            accepts={may.decide}
            onOpen={open}
            onShow={(each) => {
              setPicked("design");
              open(each);
            }}
            onMissed={canMiss ? miss : undefined}
            onAdd={
              may.add
                ? () => {
                    setDoing("add");
                  }
                : undefined
            }
          />
        ))}
      {tab === "brief" && review && <Misses misses={review.misses} />}
      {tab === "findings" && (
        <>
          <FindingList
            page={page}
            rules={rules}
            onOpen={open}
            onMissed={canMiss ? miss : undefined}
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
      {tab === "history" && (
        <>
          <History page={page} base={base} />
          {architect && review && (
            <section className="history-versions" aria-labelledby="agents-work">
              <h3 id="agents-work">What each AI reviewer did</h3>
              <AgentLanes page={page} onOpen={open} />
            </section>
          )}
        </>
      )}
    </TabPanel>
  );
  const verdict = (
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
      onReply={
        may.write
          ? () => {
              setWriting((was) => ({ ...was, reply: Date.now() }));
              setPicked("messages");
            }
          : undefined
      }
      onAsk={
        onAsk && me.can.includes("desk.ask")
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
      followed={
        decision?.status === "signed" && decision.says?.conditions.length ? (
          <FollowedConditions
            api={decisions}
            design={id}
            decision={decision.id}
            signed={decision.says.conditions}
            gives={may.own && me.can.includes("conditions.evidence")}
            onDone={setSaid}
          />
        ) : undefined
      }
      onCarryOn={() =>
        void change.run(async () => {
          await api.carryOn(id);
          await done("The review carries on");
        })
      }
    >
      {may.decide && (
        <div className="decision-do decide">
          <ButtonLink href={href(base, id, "sign")}>
            Review and decide
            <ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" />
          </ButtonLink>
          <span>
            <ButtonLink variant="secondary" href={href(base, id, "sign", "send-back")}>
              <Undo2 size={15} strokeWidth={1.75} aria-hidden="true" />
              Request changes
            </ButtonLink>
            <Button
              variant="secondary"
              onClick={() => {
                setPicked("messages");
              }}
            >
              <MessageSquare size={15} strokeWidth={1.75} aria-hidden="true" />
              Ask {page.submittedBy.name.split(" ")[0]}
            </Button>
          </span>
        </div>
      )}
    </Decision>
  );
  const overlays = (
    <>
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
          onChanged={async (words) => {
            await done(words);
            // Accepting is one step of signing, so it goes straight back to that.
            if (signing) setOpened(null);
          }}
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
      {doing === "hand-over" && (
        <HandOver
          {...{ api, page }}
          onClose={close}
          onDone={async (words) => {
            await finish(words);
            setOver(true);
          }}
        />
      )}
      {doing === "add" && decision && (
        <AddFinding
          {...{ api, standards, page, decisionId: decision.id }}
          onClose={close}
          onDone={finish}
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

  if (architect && signing && may.decide && decision) {
    return (
      <>
        {back}
        <PageHeader
          title="Your decision"
          line={`${page.name}, version ${String(page.shown)}, from ${page.submittedBy.name}`}
        />
        {notes}
        <Recommendations list={decision.recommendations} />
        <SignForm
          key={message}
          api={api}
          page={page}
          brand={{ name: me.workspace, logo: me.logo }}
          name={me.name}
          start={message === "send-back" ? "send-back" : undefined}
          onAccept={(each) => {
            open(each, "accept");
          }}
          reload={reload}
          onDecided={async (words) => {
            await done(words);
            setOver(true);
            go(base, id);
          }}
        />
        {overlays}
      </>
    );
  }

  if (architect) {
    return (
      <>
        {back}
        <div className="desk-head">
          <PageHeader
            title={page.name}
            line={
              <span className="desk-meta">
                <span>{page.team.name}</span>
                {page.team.architect && <span>Reviewer {page.team.architect}</span>}
                <span>
                  Version {page.shown}
                  {!may.latest && ` of ${String(page.version)}`}, from {page.submittedBy.name}
                </span>
                {review && (
                  <span>
                    Standards{" "}
                    {review.rules.version !== null
                      ? `version ${String(review.rules.version)}`
                      : `from ${review.rules.source}`}
                  </span>
                )}
                <Badge tone={tone}>{says}</Badge>
              </span>
            }
            actions={
              <span className="desk-actions">
                {page.mayHandOver && may.latest && (
                  <Button
                    small
                    variant="secondary"
                    onClick={() => {
                      setDoing("hand-over");
                    }}
                  >
                    <UserRoundPen size={15} strokeWidth={1.75} aria-hidden="true" />
                    Hand over
                  </Button>
                )}
                <Publish page={page} />
              </span>
            }
          />
          <Tabs label="This design" tabs={tabs} current={tab} onChange={setPicked} />
        </div>
        <p className="visually-hidden" role="status">
          {may.latest && page.who.says}
        </p>
        <div className="design-grid desk-grid">
          <div className="design-main">
            {notes}
            <div className={tab === "brief" && !unfinished(page) ? "desk-tab open" : "desk-tab"}>
              {/* The brief has its own headings. The others start a level down. */}
              {(tab !== "brief" || unfinished(page)) && (
                <h2 className="visually-hidden">{tabs.find((each) => each.id === tab)?.label}</h2>
              )}
              {panel}
            </div>
          </div>
          <div className="desk-beside">
            {over && !may.decide && <NextForYou home={home} after={id} />}
            {verdict}
            {decision && <Recommendations list={decision.recommendations} />}
            {brief && <Precedents list={brief.precedents} />}
          </div>
        </div>
        {overlays}
      </>
    );
  }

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
              <dt>Submitted by</dt>
              <dd>{page.submittedBy.name}</dd>
            </div>
            <div>
              <dt>Submitted</dt>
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
            {page.follows && (
              <div>
                <dt>Follows</dt>
                <dd>{page.follows.name}, an approved pattern</dd>
              </div>
            )}
            {may.latest && !["signed", "rejected"].includes(review?.status ?? "") && (
              <div>
                <dt>Who&apos;s next</dt>
                <dd>{next(page, may)}</dd>
              </div>
            )}
          </dl>
          <Stages stages={stagesOf(page.status)} />
          {notes}
          <div className="design-evidence">
            <h2 className="visually-hidden">The evidence</h2>
            <Tabs label="The evidence" tabs={tabs} current={tab} onChange={setPicked} />
            {panel}
          </div>
        </div>
        {verdict}
      </div>

      {overlays}
    </>
  );
}

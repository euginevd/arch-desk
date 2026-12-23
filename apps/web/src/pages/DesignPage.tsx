import {
  EmptyState,
  ErrorNotice,
  Loading,
  Notice,
  PageHeader,
  Skeleton,
  Steps,
  Toast,
} from "@arch-desk/ui";
import { useEffect, useState } from "react";
import type { DesignFinding, Me, ReviewApi } from "../api";
import type { PageProps } from "../menu";
import { go, href } from "../route";
import { useChange } from "../use-loaded";
import { AgentLanes } from "./design/AgentLanes";
import "./design/design.css";
import { DesignText, sectionId } from "./design/DesignText";
import { FindingPanel } from "./design/FindingPanel";
import { MissDialog, Misses } from "./design/Misses";
import { NewVersion } from "./design/NewVersion";
import { SignPanel } from "./design/SignPanel";
import { ThreatModelPanel } from "./design/ThreatModel";
import { useDesign } from "./design/use-design";
import { Verdict } from "./design/Verdict";
import { at, mayDo, progress, sameFinding } from "./design/words";

const back = (
  <a className="design-back" href={href("designs")}>
    Back to designs
  </a>
);

/**
 * One design, from start to signature. #/designs/<id> is its latest version, and
 * #/designs/<id>/1 is version 1, to read.
 */
export function DesignPage({ api, me, path, onAsk }: PageProps) {
  const [id = "", asked] = path;
  const version = asked && /^[1-9]\d{0,5}$/.test(asked) ? Number(asked) : null;
  return (
    <OneVersion key={`${id} ${String(version)}`} {...{ api: api.review, me, id, version, onAsk }} />
  );
}

interface OneVersionProps {
  api: ReviewApi;
  me: Me;
  id: string;
  version: number | null;
  onAsk: PageProps["onAsk"];
}

function OneVersion({ api, me, id, version, onAsk }: OneVersionProps) {
  const { page, error, reload } = useDesign(api, id, version);
  const [opened, setOpened] = useState<DesignFinding | null>(null);
  const [doing, setDoing] = useState<"sign" | "send-back" | "new-version" | "miss" | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const change = useChange();

  const section = opened?.section;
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

  if (!page) {
    if (error?.missing) {
      return (
        <>
          <PageHeader eyebrow={back} title="There's no design here" />
          <EmptyState title="We can't find that design.">
            It may belong to another team, or the address may be wrong.
          </EmptyState>
        </>
      );
    }
    return (
      <>
        <PageHeader eyebrow={back} title="Design" />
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
  const { review, decision } = page;
  // The panel stays on its finding when the chief architect gives it its number.
  const finding = opened && review?.findings.find((each) => sameFinding(opened, each));
  const { steps, current } = progress(page);
  const done = async (says: string) => {
    setSaid(says);
    await reload();
  };
  const finish = async (says: string) => {
    await done(says);
    setDoing(null);
  };
  const close = () => {
    setDoing(null);
  };
  const canMiss = may.mark && ["drafted", "sent-back", "signed"].includes(review?.status ?? "");

  return (
    <>
      <PageHeader
        eyebrow={back}
        title={page.name}
        line={`${page.team.name}. Version ${String(page.shown)}, sent in by ${page.submittedBy.name}, ${at(page.submittedAt)}`}
        actions={
          page.versions.length > 1 && (
            <label className="version-pick">
              Version
              <select
                className="input"
                value={page.shown}
                onChange={(event) => {
                  const to = Number(event.target.value);
                  go("designs", id, ...(to === page.version ? [] : [String(to)]));
                }}
              >
                {page.versions.map((each) => (
                  <option key={each.version} value={each.version}>
                    {each.version}
                    {each.version === page.version ? ", latest" : ""}
                  </option>
                ))}
              </select>
            </label>
          )
        }
      />
      <p className="visually-hidden" role="status">
        {may.latest && page.who.says}
      </p>
      {error && (
        <Notice tone="warn">We lost touch with the server, so this may be out of date.</Notice>
      )}
      {!may.latest && (
        <Notice tone="info">
          This is version {page.shown}, kept as it was.{" "}
          <a href={href("designs", id)}>See version {page.version}</a>, the latest.
        </Notice>
      )}
      {page.origin?.rulesNote && <Notice tone="warn">{page.origin.rulesNote}</Notice>}
      {page.origin && <Notice tone="info">{page.origin.says}</Notice>}
      <Steps label="Where it's up to" steps={steps} current={current} />
      {change.error && <ErrorNotice>{change.error}</ErrorNotice>}
      <Verdict
        page={page}
        may={may}
        busy={change.busy}
        onSign={() => {
          setDoing("sign");
        }}
        onSendBack={() => {
          setDoing("send-back");
        }}
        onNewVersion={() => {
          setDoing("new-version");
        }}
        onAsk={
          me.can.includes("desk.ask")
            ? () => {
                onAsk(`Why does ${page.name} (${page.id}) stand where it does?`);
              }
            : undefined
        }
        onCarryOn={() =>
          void change.run(async () => {
            await api.carryOn(id);
            await done("The review carries on");
          })
        }
      />
      <AgentLanes page={page} testing={me.features.includes("assurance-team")} onOpen={setOpened} />
      <ThreatModelPanel api={api} page={page} onAsked={done} />
      <DesignText
        page={page}
        open={finding ?? null}
        onOpen={setOpened}
        onMissed={
          canMiss
            ? () => {
                setDoing("miss");
              }
            : undefined
        }
      />
      {review && <Misses misses={review.misses} />}

      {finding && (
        <FindingPanel
          key={finding.provisional ? "provisional" : finding.id}
          api={api}
          page={page}
          finding={finding}
          may={may}
          onClose={() => {
            setOpened(null);
          }}
          onChanged={done}
        />
      )}
      {(doing === "sign" || doing === "send-back") && may.decide && decision && (
        <SignPanel
          api={api}
          page={page}
          name={me.name}
          sendBack={doing === "send-back"}
          onClose={close}
          reload={reload}
          onDecided={finish}
        />
      )}
      {doing === "new-version" && (
        <NewVersion api={api} page={page} onClose={close} onDone={finish} />
      )}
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

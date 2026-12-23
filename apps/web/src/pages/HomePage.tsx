import {
  Button,
  EmptyState,
  ErrorNotice,
  Loading,
  Notice,
  PageHeader,
  Skeleton,
} from "@arch-desk/ui";
import { type ReactNode, useState } from "react";
import type { Home, Me } from "../api";
import { AskBox } from "../components/AskBox";
import { SubmitDesign } from "../components/SubmitDesign";
import { designRow, ListHead, WorkRows } from "../components/WorkRows";
import { count, isMoving } from "../design-words";
import type { PageProps } from "../menu";
import { href } from "../route";
import { useLoaded } from "../use-loaded";
import { usePoll } from "../use-poll";
import { Brief } from "./home/Brief";
import { type Figure, Figures } from "./home/Figures";
import { Folded } from "./home/Folded";
import { JustFinished } from "./home/JustFinished";
import { Running, runningNow } from "./home/Running";
import { signedRow, waitingRows } from "./home/waiting";
import "./HomePage.css";

const today = new Intl.DateTimeFormat("en-AU", { weekday: "long", day: "numeric", month: "long" });

/** How often the server checks for alerts. */
const CHECKED_MS = 60_000;

const greeting = (hour: number) =>
  hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

const sendsDesigns = (me: Me) => me.can.includes("designs.submit");
const asks = (me: Me) => me.can.includes("designs.read");

/** What the page is for, when there's no brief to say it. */
function lineFor(me: Me): string | undefined {
  if (me.roles.every((role) => role === "administrator")) {
    return `How arch-desk is running for ${me.workspace}.`;
  }
  return me.roles.every((role) => role === "risk_audit")
    ? "The latest decisions, and who signed them."
    : undefined;
}

/** What needs this person today. Someone who only runs the app sees how it's running instead. */
export function HomePage({ api, me, onAsk }: PageProps) {
  const now = new Date();
  const { data: home, error, reload } = useLoaded(api.home.get);
  const [sending, setSending] = useState<{ from: "files" | "repo"; files: File[] } | null>(null);
  const moving =
    Boolean(home?.namedArchitect?.figures.underWay) ||
    (home?.projectTeam?.designs.some(isMoving) ?? false);
  // Nothing on an administrator's changes faster than the server checks for alerts.
  usePoll(reload, moving || Boolean(home?.administrator), moving ? undefined : CHECKED_MS);
  const sends = sendsDesigns(me);
  const askBox = asks(me) && (
    <AskBox
      prompt={
        sends
          ? "What do you need reviewed? Drop in a design, or ask a question."
          : "What do you want to know? Ask about a design, a rule or a decision."
      }
      onAsk={onAsk}
      onFiles={
        sends
          ? (files) => {
              setSending({ from: "files", files });
            }
          : undefined
      }
      onRepo={
        sends
          ? () => {
              setSending({ from: "repo", files: [] });
            }
          : undefined
      }
    />
  );
  return (
    <>
      <PageHeader
        eyebrow={today.format(now)}
        title={`${greeting(now.getHours())}, ${me.name.split(" ")[0] ?? me.name}`}
        line={lineFor(me)}
      />
      {sends && !me.teams.length && !me.roles.includes("named_architect") && (
        // As when someone's first sign-in is with their work login.
        <Notice>
          You're not on a project team yet, so there are no designs here to see. Ask an
          administrator to add you to one.
        </Notice>
      )}
      {error ? (
        <>
          <ErrorNotice>{error}</ErrorNotice>
          {askBox}
        </>
      ) : home ? (
        <Work
          home={home}
          askBox={askBox}
          onSend={() => {
            setSending({ from: "files", files: [] });
          }}
          onHandled={(alert) => api.home.handled(alert).then(reload)}
        />
      ) : (
        <>
          <Loading>Loading what's waiting…</Loading>
          <Skeleton rows={4} />
        </>
      )}
      {sending && (
        <SubmitDesign
          api={api.designs}
          me={me}
          {...sending}
          onSent={() => void reload().catch(() => undefined)}
          onClose={() => {
            setSending(null);
          }}
        />
      )}
    </>
  );
}

interface WorkProps {
  home: Home;
  /** Sits over the lists, for someone who can ask. */
  askBox: ReactNode;
  onSend: () => void;
  /** Marks an alert as handled, by its id. */
  onHandled: (alert: string) => Promise<unknown>;
}

/** Each part shows for the roles the server answered for. */
function Work({ home, askBox, onSend, onHandled }: WorkProps) {
  const { projectTeam, namedArchitect, rulesOwner, riskAudit, administrator } = home;
  const waiting = waitingRows(home);
  // Someone who only runs the app came for that, so it isn't folded away.
  const onlyRuns = !(projectTeam ?? namedArchitect ?? rulesOwner ?? riskAudit);
  return (
    <>
      {(projectTeam ?? namedArchitect ?? rulesOwner) && <Brief home={home} waiting={waiting} />}
      {namedArchitect && <Figures items={figuresFor(namedArchitect.figures)} />}
      {askBox}
      {(projectTeam ?? namedArchitect ?? rulesOwner) && (
        <>
          <ListHead
            title="Waiting on you"
            waiting={waiting.length}
            {...(waiting.length > 1 && { note: "most urgent first" })}
          />
          {waiting.length ? (
            <WorkRows label="Waiting on you" rows={waiting} firstUp />
          ) : (
            <p className="home-none">
              Nothing is waiting on you.
              {rulesOwner && !projectTeam && !namedArchitect && (
                <>
                  {" "}
                  <a href={href("standards")}>See the rules in use</a>.
                </>
              )}
            </p>
          )}
        </>
      )}
      {projectTeam && (
        <Folded
          title="Your designs"
          says={count(projectTeam.designs.length, "design")}
          open={!waiting.length}
        >
          {projectTeam.designs.length ? (
            <WorkRows
              label="Your designs"
              rows={projectTeam.designs.map((each) => designRow(each, false))}
            />
          ) : (
            <EmptyState
              title="You haven't sent in a design yet."
              action={
                <Button variant="secondary" onClick={onSend}>
                  Send in a design
                </Button>
              }
            >
              The architects review it, and a named architect decides.
            </EmptyState>
          )}
        </Folded>
      )}
      {(projectTeam ?? namedArchitect) && (
        <JustFinished items={home.justFinished} open={!waiting.length} />
      )}
      {riskAudit && (
        <Folded
          title="Newly signed"
          says={count(riskAudit.newlySigned.length, "decision")}
          open={!waiting.length}
        >
          {riskAudit.newlySigned.length ? (
            <WorkRows label="Newly signed" rows={riskAudit.newlySigned.map(signedRow)} />
          ) : (
            <p className="home-none">No decision has been signed yet.</p>
          )}
        </Folded>
      )}
      {administrator &&
        (onlyRuns ? (
          <Running facts={administrator} onHandled={onHandled} />
        ) : (
          <Folded title="How arch-desk is running" says={runningNow(administrator)} open={false}>
            <Running facts={administrator} onHandled={onHandled} />
          </Folded>
        ))}
    </>
  );
}

/** A named architect's four figures (docs/experience.md 2.1). */
const figuresFor = ({
  underWay,
  stuck,
  exceptionsEnding,
  signedThisMonth,
}: NonNullable<Home["namedArchitect"]>["figures"]): Figure[] => [
  {
    n: underWay,
    says: underWay === 1 ? "review under way" : "reviews under way",
    to: href("designs"),
  },
  {
    n: stuck,
    says: stuck === 1 ? "review stuck" : "reviews stuck",
    to: href("designs"),
    hot: stuck > 0,
  },
  {
    n: exceptionsEnding,
    says: `${exceptionsEnding === 1 ? "exception" : "exceptions"} ending within a month`,
    to: href("decisions"),
  },
  {
    n: signedThisMonth,
    says: `${signedThisMonth === 1 ? "decision" : "decisions"} signed this month`,
    to: href("decisions"),
  },
];

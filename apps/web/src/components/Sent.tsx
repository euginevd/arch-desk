import { ButtonLink, Dialog, Notice } from "@arch-desk/ui";
import { Check, PenLine, ScanSearch } from "lucide-react";
import type { ReactNode } from "react";
import type { Received, ReviewAgent, ReviewApi, ReviewedDesign } from "../api";
import { count } from "../design-words";
import { useDesign } from "../pages/design/use-design";
import { href } from "../route";
import { CHIEF, REVIEWERS } from "../reviewers";
import { day } from "../when";
import { AgentIcon } from "./AgentIcon";
import "./Sent.css";

interface SentProps {
  api: ReviewApi;
  received: Received;
  name: string;
  /** How many sections they marked "Not known yet". */
  notKnown: number;
  /** The reviewer who looks after the team. */
  architect?: string | null;
  onClose: () => void;
}

/** What a design is doing once it's in, or what to add before a review can start. */
export function Sent({ received, name, ...props }: SentProps) {
  const { id, version, missing, add } = received;
  const which = (
    <p className="sent-which">
      <b>{name}</b>
      <span>
        {id} · Version {version}
      </span>
    </p>
  );
  if (!missing.length) return <Under {...props} {...{ received, which }} />;
  return (
    <Dialog
      title="Design saved, with something to add"
      onClose={props.onClose}
      actions={<Ways id={id} says="View design" onClose={props.onClose} />}
    >
      {which}
      <p>The review can't start until a new version has:</p>
      <ul className="sent-add">
        {add.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </Dialog>
  );
}

/** The review as it happens. It's the design's own page underneath, so the two can't disagree. */
function Under({
  api,
  received,
  which,
  notKnown,
  architect,
  onClose,
}: Omit<SentProps, "name"> & { which: ReactNode }) {
  const { page } = useDesign(api, received.id, received.version);
  const { says, step, decision } = progressOf(page, architect ?? "A reviewer");
  const waiting = page ? page.waiting : received.waiting;
  return (
    <Dialog
      title="Design submitted"
      onClose={onClose}
      actions={
        <Ways
          id={received.id}
          says={step === "done" ? "View design" : "View progress"}
          onClose={onClose}
        />
      }
    >
      {which}
      {waiting && <Notice>{waiting}</Notice>}
      <ol className="sent-steps">
        <Step icon={<Check size={16} strokeWidth={2.5} />} state="done" title="Submitted">
          {notKnown > 0 &&
            `${count(notKnown, "section")} marked "Not known yet". The AI reviewers and your reviewer can see which.`}
        </Step>
        <Step
          icon={
            step === "done" ? (
              <Check size={16} strokeWidth={2.5} />
            ) : (
              <ScanSearch size={16} strokeWidth={1.75} />
            )
          }
          state={step}
          title="AI review"
          more={
            <ul className="sent-agents" aria-label="AI reviewers">
              {REVIEWERS.map(([agent, label]) => {
                const status =
                  page?.review?.agents.find((each) => each.name === agent)?.status ?? "waiting";
                return (
                  <li key={agent} className={`sent-${status}`}>
                    <AgentIcon agent={agent} />
                    {label}
                    <span>{doing(agent, status, page?.review?.agents)}</span>
                  </li>
                );
              })}
            </ul>
          }
        >
          <span role="status">{says}</span>
        </Step>
        <Step
          icon={<PenLine size={16} strokeWidth={1.75} />}
          state={decision.now ? "now" : "next"}
          title={decision.now ? "Awaiting human decision" : "Human decision"}
        >
          {decision.says}
        </Step>
      </ol>
      <p className="sent-after">We'll show it on Home when there's something for you to do.</p>
    </Dialog>
  );
}

function doing(
  agent: string,
  status: ReviewAgent["status"],
  all: readonly ReviewAgent[] = [],
): string {
  switch (status) {
    case "running":
      // The chief reviewer plans it first, and sums up once the others are done.
      if (agent !== CHIEF) return "Reading";
      return all.some((each) => each.name !== CHIEF && each.status === "waiting")
        ? "Planning"
        : "Summing up";
    case "done":
      return "Done";
    case "failed":
      return "Couldn't finish";
    case "waiting":
      return "Waiting";
  }
}

type State = "done" | "now" | "next";

function progressOf(
  page: ReviewedDesign | null,
  architect: string,
): { says: string; step: State; decision: { now: boolean; says: string } } {
  const later = { now: false, says: `${architect} decides after the AI review.` };
  const agents = page?.review?.agents ?? [];
  switch (page?.status.key) {
    case "findings":
    case "decision":
    case "changes":
    case "signed":
    case "rejected": {
      const { dueOn } = page;
      const theirs = page.status.key === "decision";
      return {
        says: theirs ? "Finished." : `Finished. ${page.status.says}.`,
        step: "done",
        decision: {
          now: theirs,
          says:
            theirs && dueOn ? `${architect} decides by ${day(dueOn)}.` : `${architect} decides.`,
        },
      };
    }
    case "reviewing":
      return {
        says: `${String(agents.filter(({ status }) => status === "done").length)} of ${String(REVIEWERS.length)} done`,
        ...{ step: "now", decision: later },
      };
    case "stopped":
      return {
        says: `Interrupted. ${architect} can carry it on.`,
        ...{ step: "now", decision: later },
      };
    default:
      return { says: "Waiting to start", step: "next", decision: later };
  }
}

function Ways({ id, says, onClose }: { id: string; says: string; onClose: () => void }) {
  return (
    <>
      <ButtonLink href={href("requests", id)} data-autofocus onClick={onClose}>
        {says}
      </ButtonLink>
      <ButtonLink variant="secondary" href={href("requester")}>
        Back to Home
      </ButtonLink>
    </>
  );
}

function Step({
  icon,
  title,
  state,
  more,
  children,
}: {
  icon: ReactNode;
  title: string;
  state: State;
  more?: ReactNode;
  children: ReactNode;
}) {
  return (
    <li className={`sent-step-${state}`}>
      <span className="sent-dot" aria-hidden="true">
        {icon}
      </span>
      <div>
        <b>{title}</b>
        {children && <small>{children}</small>}
        {more}
      </div>
    </li>
  );
}

import {
  Badge,
  Button,
  EmptyState,
  ErrorNotice,
  Loading,
  PageHeader,
  Skeleton,
} from "@arch-desk/ui";
import { ArrowRight, Check, CircleAlert, FileUp } from "lucide-react";
import { useState } from "react";
import type { DesignSummary, DraftRow, TeamTask } from "../api";
import { AgentIcon } from "../components/AgentIcon";
import { UploadDesign } from "../components/UploadDesign";
import { isMoving, standing } from "../design-words";
import type { PageProps } from "../menu";
import { href } from "../route";
import { useLoaded } from "../use-loaded";
import { usePoll } from "../use-poll";
import { day } from "../when";
import { DesignPage } from "./DesignPage";
import "./RequestsPage.css";

/** What this person's teams have sent in. #/requests/<id> is one of them, from start to finish. */
export function RequestsPage(props: PageProps) {
  return props.path.length ? <DesignPage key={props.path[0]} {...props} /> : <All {...props} />;
}

function All({ api }: PageProps) {
  // Home has the designs and what each one needs from the team, from the same moment.
  const { data: home, error, reload } = useLoaded(api.home.get);
  const { data: drafts } = useLoaded(api.drafts.list);
  const [sending, setSending] = useState(false);
  const { designs = [], waiting = [] } = home?.projectTeam ?? {};
  usePoll(reload, designs.some(isMoving));
  const tasks = (id: string) => waiting.filter((each) => each.design.id === id);
  const signed = designs.filter((each) => each.column === "signed");
  // What needs this person comes first. Each half stays newest first.
  const going = designs
    .filter((each) => each.column !== "signed")
    .sort((a, b) => Number(tasks(b.id).length > 0) - Number(tasks(a.id).length > 0));
  const ask = (
    <Button
      onClick={() => {
        setSending(true);
      }}
    >
      <FileUp size={17} strokeWidth={1.75} aria-hidden="true" />
      Upload solution design
    </Button>
  );
  return (
    <div className="mine">
      <PageHeader title="Designs" actions={(designs.length > 0 || !!drafts?.length) && ask} />
      {error ? (
        <ErrorNotice>{error}</ErrorNotice>
      ) : !home ? (
        <>
          <Loading>Loading your designs…</Loading>
          <Skeleton rows={4} />
        </>
      ) : designs.length || drafts?.length ? (
        <>
          <Unsent drafts={drafts ?? []} />
          <Group title="In progress" designs={going} tasks={tasks} />
          <Group title="Signed" designs={signed} tasks={tasks} />
        </>
      ) : (
        <EmptyState title="No designs yet" action={ask}>
          Upload a solution design, or draft one from Home. Five AI architects read it, then a named
          architect decides.
        </EmptyState>
      )}
      {sending && (
        <UploadDesign
          api={api.drafts}
          onClose={() => {
            setSending(false);
          }}
        />
      )}
    </div>
  );
}

/** Drafts nobody has sent yet. Only the person who started one sees it. */
function Unsent({ drafts }: { drafts: readonly DraftRow[] }) {
  if (!drafts.length) return null;
  return (
    <>
      <h2 className="mine-group">
        Drafts <span>{drafts.length}</span>
      </h2>
      <ul className="mine-cards" aria-label="Drafts">
        {drafts.map((each) => (
          <li key={each.id}>
            <a className="mine-card signed" href={href("requester", "draft", each.id)}>
              <span className="mine-head">
                <b>{each.name || "Untitled solution"}</b>
                <Badge tone="neutral">
                  {each.left
                    ? `${String(each.left)} section${each.left === 1 ? "" : "s"} to go`
                    : "Ready to submit"}
                </Badge>
                <small>Last changed {day(each.at)}</small>
              </span>
            </a>
          </li>
        ))}
      </ul>
    </>
  );
}

function Group({
  title,
  designs,
  tasks,
}: {
  title: string;
  designs: readonly DesignSummary[];
  tasks: (id: string) => TeamTask[];
}) {
  if (!designs.length) return null;
  return (
    <>
      <h2 className="mine-group">
        {title} <span>{designs.length}</span>
      </h2>
      <ul className="mine-cards" aria-label={title}>
        {designs.map((each) => (
          <li key={each.id}>
            <Card design={each} tasks={tasks(each.id)} />
          </li>
        ))}
      </ul>
    </>
  );
}

const STAGES = ["Sent in", "Architects", "Decision", "Signed"];

/** One design: where it's up to, and what it needs from the team. The whole card opens it. */
function Card({ design, tasks }: { design: DesignSummary; tasks: readonly TeamTask[] }) {
  const at = standing(design, false);
  const [task, ...more] = tasks;
  const working = isMoving(design) ? design.who.agents : [];
  const version = design.version > 1 ? `, version ${String(design.version)}` : "";
  const signed = design.column === "signed";
  return (
    <a className={signed ? "mine-card signed" : "mine-card"} href={href("requests", design.id)}>
      <span className="mine-head">
        <b>{design.name}</b>
        {/* What the team has to do is said below, once. */}
        {!task && <Badge tone={at.badge.tone}>{at.badge.says}</Badge>}
        <small>
          {design.id}, sent in {day(design.submittedAt)}
          {version}
        </small>
      </span>
      {!signed && (
        <>
          {" "}
          <span className="visually-hidden">. {at.stageSays}. </span>
          <span className="mine-track" aria-hidden="true">
            {STAGES.map((name, i) => {
              const stage = i === 0 && at.stage === 0 && task ? "Sent back" : name;
              const state = i < at.stage || at.stage > 2 ? "done" : i === at.stage ? "now" : "next";
              return (
                <span key={name} className={at.stopped && state === "now" ? "stopped" : state}>
                  <i>{state === "done" && <Check size={13} strokeWidth={3} />}</i>
                  {stage}
                </span>
              );
            })}
          </span>
        </>
      )}
      {task ? (
        <span className="mine-next needs">
          <CircleAlert size={17} strokeWidth={1.75} aria-hidden="true" />
          <span>
            <b>{task.title}</b>
            <small>{more.length ? `And ${String(more.length)} more` : task.detail}</small>
          </span>
          <ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" />
        </span>
      ) : signed ? null : (
        <span className="mine-next">
          {working.map((agent) => (
            <AgentIcon key={agent} agent={agent} />
          ))}
          <span>{working.length ? design.who.says : at.why}</span>
          <ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" />
        </span>
      )}
    </a>
  );
}

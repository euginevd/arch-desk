import { AssistantMark, ErrorNotice, Notice } from "@arch-desk/ui";
import { ArrowRight, CircleAlert } from "lucide-react";
import { useState } from "react";
import type { DesignSummary, Home, TeamTask } from "../api";
import { AskBox } from "../components/AskBox";
import { SubmitDesign } from "../components/SubmitDesign";
import { Templates } from "../components/Templates";
import { Strip } from "../components/WorkRows";
import { count, isMoving, needs, standing } from "../design-words";
import type { PageProps } from "../menu";
import { href } from "../route";
import { useLoaded } from "../use-loaded";
import { usePoll } from "../use-poll";
import { day } from "../when";
import "./RequesterPage.css";

type Work = NonNullable<Home["projectTeam"]>;
/** The list on Home is short. Designs has every one. */
const SHOWN = 4;

/** The Requester portal's first page: start a solution design, and see where yours are up to. */
export function RequesterPage({ api, me, onAsk }: PageProps) {
  const { data: home, error, reload } = useLoaded(api.home.get);
  /** The files a new request starts with, or null while there isn't one. */
  const [sending, setSending] = useState<File[] | null>(null);
  const work = home?.projectTeam;
  usePoll(reload, work?.designs.some(isMoving) ?? false);
  return (
    <div className="hello">
      <section className="hello-start">
        <AssistantMark size={44} />
        <h1>
          Hi <em>{me.name.split(" ")[0]}.</em>
        </h1>
        <p className="hello-line">What are you working on?</p>
        {error && <ErrorNotice>{error}</ErrorNotice>}
        {!me.teams.length && (
          // As when someone's first sign-in is with their work login.
          <Notice>
            You're not on a project team yet, so there are no designs here to see. Ask an
            administrator to add you to one.
          </Notice>
        )}
        {work && <Waiting work={work} />}
        <AskBox
          large
          prompt="Describe it, ask a question, or drop in a solution design"
          onAsk={onAsk}
          onUpload={() => {
            setSending([]);
          }}
          onDraft={() => {
            window.location.assign(href("requester", "draft"));
          }}
          onFiles={setSending}
        />
        {work && work.designs.length > 0 && <Mine work={work} />}
      </section>
      <Templates api={api.templates} />
      {sending && (
        <SubmitDesign
          api={api.designs}
          me={me}
          files={sending}
          onSent={() => void reload().catch(() => undefined)}
          onClose={() => {
            setSending(null);
          }}
        />
      )}
    </div>
  );
}

/** The next thing the team has to do, and how many more there are. Nothing when there's nothing. */
function Waiting({ work: { designs, waiting } }: { work: Work }) {
  const [next, ...more] = waiting;
  const design = designs.find((each) => each.id === next?.design.id);
  if (!next) return null;
  return (
    <a className="hello-news" href={href("requests", next.design.id)}>
      <CircleAlert size={17} strokeWidth={1.75} aria-hidden="true" />
      <span>
        <small>
          Waiting on you{more.length > 0 && `, with ${count(more.length, "other thing")} below`}
        </small>
        <b>
          {next.design.name}: {design ? lower(needs(next, design)) : lower(next.title)}
        </b>
      </span>
      <span className="hello-go">
        Open
        <ArrowRight size={15} strokeWidth={1.75} aria-hidden="true" />
      </span>
    </a>
  );
}

const lower = (words: string) => words.charAt(0).toLowerCase() + words.slice(1);

/** Their designs, with what needs them first and where each of the others is. */
function Mine({ work: { designs, waiting } }: { work: Work }) {
  const task = (id: string) => waiting.find((each) => each.design.id === id);
  const rank = (each: DesignSummary) => (task(each.id) ? 0 : each.column === "signed" ? 2 : 1);
  const rows = [...designs].sort((a, b) => rank(a) - rank(b)).slice(0, SHOWN);
  return (
    <>
      <div className="hello-head">
        <h2>Your designs</h2>
        <a href={href("requests")}>
          {designs.length > SHOWN ? `See all ${String(designs.length)}` : "See all"}
        </a>
      </div>
      <ul className="hello-designs" aria-label="Your designs">
        {rows.map((each) => (
          <li key={each.id}>
            <Row design={each} task={task(each.id)} />
          </li>
        ))}
      </ul>
    </>
  );
}

function Row({ design, task }: { design: DesignSummary; task: TeamTask | undefined }) {
  const at = standing(design, false);
  const signed = design.column === "signed";
  return (
    <a href={href("requests", design.id)}>
      <span className="hello-name">
        <b>{design.name}</b>
        <small>
          {task?.kind === "open-findings" ? at.why : `Sent in ${day(design.submittedAt)}`}
          <span className="visually-hidden">. {at.stageSays}.</span>
        </small>
      </span>
      <Strip at={at} says={false} />
      <span className={task ? "hello-where needs" : signed ? "hello-where done" : "hello-where"}>
        {task
          ? needs(task, design)
          : signed
            ? "Signed"
            : isMoving(design)
              ? design.who.says
              : at.why}
      </span>
      <ArrowRight size={15} strokeWidth={1.75} aria-hidden="true" />
    </a>
  );
}

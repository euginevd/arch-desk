import { AssistantMark, Button, ErrorNotice, Input, Notice } from "@arch-desk/ui";
import { ArrowRight, CircleAlert, CircleHelp, MessageSquareText } from "lucide-react";
import { useState } from "react";
import type { Asked, DesignSummary, DraftRow, Home, TeamTask, Unread } from "../api";
import { AskBox } from "../components/AskBox";
import { Ideas } from "../components/Ideas";
import { UploadDesign } from "../components/UploadDesign";
import { Templates } from "../components/Templates";
import { Strip } from "../components/WorkRows";
import { count, isMoving, needs, standing } from "../design-words";
import type { PageProps } from "../menu";
import { DraftPage } from "./DraftPage";
import { href } from "../route";
import { useChange, useLoaded } from "../use-loaded";
import { usePoll } from "../use-poll";
import { day } from "../when";
import "./RequesterPage.css";

type Work = NonNullable<Home["projectTeam"]>;
/** The list on Home is short. Designs has every one. */
const SHOWN = 3;

/** The Requester portal's first page. #/requester/draft is a solution design being put together. */
export function RequesterPage(props: PageProps) {
  return props.path[0] === "draft" ? <DraftPage {...props} /> : <Hello {...props} />;
}

/** What someone types when they mean the buttons. */
const DRAFT =
  /^(?:(?:please|can you|could you|help me|i want to|i need to|let's)\s+){0,2}(?:draft|write|start|create|make)\s+(?:me\s+)?(?:an?\s+|my\s+|the\s+)?(?:new\s+)?(?:solution design|solution architecture|sd|design)\b[\s.!?]*(.*)$/is;
const UPLOAD =
  /^(?:please\s+)?(?:upload|send in|submit)\s+(?:an?\s+|my\s+|the\s+)?(?:solution design|sd|design)[\s.!?]*$/i;

/** Start a solution design, and see where yours are up to. */
function Hello({ api, me, unread, onAsk }: PageProps) {
  const { data: home, error, reload } = useLoaded(api.home.get);
  const { data: drafts } = useLoaded(api.drafts.list);
  const { data: asks, reload: again } = useLoaded(api.drafts.asks);
  /** The files an upload starts with, or null while there isn't one. */
  const [sending, setSending] = useState<File[] | null>(null);
  const start = useChange();
  const work = home?.projectTeam;
  usePoll(reload, work?.designs.some(isMoving) ?? false);
  const latest = work?.designs[0];

  /** Opens the guided draft, with what they typed as its first answer. */
  const draft = (said?: string) =>
    void start.run(async () => {
      const opened = await api.drafts.start(said ? { said } : {});
      window.location.assign(href("requester", "draft", opened.id));
    });
  const ask = (question: string) => {
    const wants = DRAFT.exec(question);
    if (wants && me.teams.length) draft(wants[1] ? question : undefined);
    else if (UPLOAD.test(question) && me.teams.length) setSending([]);
    else onAsk(question);
  };
  return (
    <div className="hello">
      <section className="hello-start">
        <AssistantMark size={44} />
        <h1>
          Hi <em>{me.name.split(" ")[0]}.</em>
        </h1>
        <p className="hello-line">What are you working on?</p>
        {(error ?? start.error) && <ErrorNotice>{error ?? start.error}</ErrorNotice>}
        {!me.teams.length && (
          // As when someone's first sign-in is with their work login.
          <Notice>
            You're not on a project team yet, so there are no designs here to see. Ask an
            administrator to add you to one.
          </Notice>
        )}
        {work && <Waiting work={work} />}
        {unread[0] && <Wrote latest={unread[0]} more={unread.length - 1} />}
        {asks?.map((each) => (
          <AskedOfYou
            key={each.id}
            ask={each}
            onAnswer={async (words) => {
              await api.drafts.answer(each.id, words);
              await again();
            }}
          />
        ))}
        <AskBox
          large
          prompt="Describe it, ask a question, or drop in a solution design"
          onAsk={ask}
          onUpload={() => {
            setSending([]);
          }}
          onDraft={() => {
            draft();
          }}
          onFiles={setSending}
        />
        <Ideas
          ideas={[
            "Do I need a privacy impact assessment?",
            latest ? "Where's my latest design up to?" : "What happens after I submit?",
            "What's our standard for cloud hosting?",
            "Which pattern should I use for an AI agent?",
            "What are our rules on personal data?",
          ]}
          onAsk={onAsk}
        />
        {work && drafts && <Mine work={work} drafts={drafts} />}
      </section>
      <Templates api={api.templates} />
      {sending && (
        <UploadDesign
          api={api.drafts}
          files={sending}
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
    <a
      className="hello-news"
      href={href("requests", next.design.id, ...(next.kind === "go-live" ? ["go-live"] : []))}
    >
      <CircleAlert size={17} strokeWidth={1.75} aria-hidden="true" />
      <span>
        <small>
          Waiting on you{more.length > 0 && `, and ${count(more.length, "other thing")}`}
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

/** What an architect wrote to the team. It opens the conversation, where they answer. */
function Wrote({ latest, more }: { latest: Unread; more: number }) {
  return (
    <a
      className="hello-news"
      href={
        latest.comment
          ? href("requests", latest.design.id, "comments", latest.comment)
          : href("requests", latest.design.id, "messages", latest.id)
      }
    >
      <MessageSquareText size={17} strokeWidth={1.75} aria-hidden="true" />
      <span>
        <small>
          {latest.by} {latest.comment ? "commented on" : "wrote about"} {latest.design.name}
          {more > 0 && `, and ${count(more, "other message")}`}
        </small>
        <b className="hello-words">{latest.words}</b>
      </span>
      <span className="hello-go">
        Reply
        <ArrowRight size={15} strokeWidth={1.75} aria-hidden="true" />
      </span>
    </a>
  );
}

/** Something a teammate needs from them to finish a design. They answer it here. */
function AskedOfYou({ ask, onAnswer }: { ask: Asked; onAnswer: (words: string) => Promise<void> }) {
  const [words, setWords] = useState("");
  const change = useChange();
  return (
    <form
      className="hello-news asked"
      onSubmit={(event) => {
        event.preventDefault();
        void change.run(() => onAnswer(words.trim()));
      }}
    >
      <CircleHelp size={17} strokeWidth={1.75} aria-hidden="true" />
      <div>
        <small>
          {ask.by} asks about {ask.design}
        </small>
        <b>{ask.question}</b>
        <div className="asked-reply">
          <Input
            aria-label={`Answer ${ask.by}`}
            placeholder="Type your answer"
            maxLength={2000}
            value={words}
            onChange={(event) => {
              setWords(event.target.value);
            }}
          />
          <Button type="submit" small disabled={change.busy || !words.trim()}>
            Send it back
          </Button>
        </div>
        {change.error && <ErrorNotice>{change.error}</ErrorNotice>}
      </div>
    </form>
  );
}

const lower = (words: string) => words.charAt(0).toLowerCase() + words.slice(1);

/** Their latest few, sent in or still being written. What's in "Waiting on you" isn't said twice. */
function Mine({ work: { designs, waiting }, drafts }: { work: Work; drafts: readonly DraftRow[] }) {
  const task = (id: string) => waiting.find((each) => each.design.id === id);
  const rows = [
    ...drafts.map((each) => ({ at: each.at, id: each.id, row: <Unsent draft={each} /> })),
    ...designs
      .filter((each) => each.id !== waiting[0]?.design.id)
      .map((each) => ({
        at: each.submittedAt,
        id: each.id,
        row: <Row design={each} task={task(each.id)} />,
      })),
  ]
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, SHOWN);
  if (!rows.length) return null;
  return (
    <>
      <div className="hello-head">
        <h2>Your designs</h2>
        <a href={href("requests")}>See all</a>
      </div>
      <ul className="hello-designs" aria-label="Your designs">
        {rows.map(({ id, row }) => (
          <li key={id}>{row}</li>
        ))}
      </ul>
    </>
  );
}

function Unsent({ draft }: { draft: DraftRow }) {
  return (
    <a href={href("requester", "draft", draft.id)}>
      <span className="hello-name">
        <b>{draft.name || "Untitled solution"}</b>
        <small>
          {draft.next ? "Next version" : "Draft"}, last changed {day(draft.at)}
          {draft.by && `, shared by ${draft.by}`}
        </small>
      </span>
      <span />
      <span className="hello-where">
        {draft.toResolve
          ? `${String(draft.toResolve)} to resolve`
          : draft.left
            ? `${count(draft.left, "section")} to go`
            : "Ready to submit"}
      </span>
      <ArrowRight size={15} strokeWidth={1.75} aria-hidden="true" />
    </a>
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

import { AssistantMark, Avatar, Button, ErrorNotice, Input, Notice } from "@arch-desk/ui";
import { ArrowRight, CircleAlert, CircleHelp } from "lucide-react";
import { useCallback, useState } from "react";
import type { Asked, DesignSummary, DraftRow, Home, TeamTask, Unread } from "../api";
import { AskBox } from "../components/AskBox";
import { Ideas } from "../components/Ideas";
import { UploadDesign } from "../components/UploadDesign";
import { Templates } from "../components/Templates";
import { StageLine } from "../components/Stages";
import {
  count,
  draftNeeds,
  isMoving,
  needingYou,
  needs,
  type NeedsYou,
  refOf,
  stagesOf,
} from "../design-words";
import type { PageProps } from "../menu";
import { DraftPage } from "./DraftPage";
import { onlyRequests, seesRequests } from "./early-check/words";
import { EarlyChecksPage } from "./EarlyChecksPage";
import { go, href } from "../route";
import { useChange, useLoaded } from "../use-loaded";
import { usePoll } from "../use-poll";
import { day } from "../when";
import "./RequesterPage.css";

type Work = NonNullable<Home["projectTeam"]>;
/** The list on Home is short. Designs has every one. */
const SHOWN = 3;

/** The Requester portal's first page. #/requester/draft is a solution design being put together. */
export function RequesterPage(props: PageProps) {
  // Someone who only checks requests has that as their Home, and so does everyone while Design is off.
  if (!props.me.can.includes("designs.submit") || onlyRequests(props.me))
    return <EarlyChecksPage {...props} path={[]} />;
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
  const sees = seesRequests(me);
  const { data: requests } = useLoaded(
    useCallback(async () => (sees ? await api.requests.list() : []), [api, sees]),
  );
  const ready = requests?.filter(({ designs }) => designs);
  // Their own unfinished ones are on Requests. These are the ones someone else is waiting on.
  const held = requests?.filter(({ waits, own, designs }) => waits && !own && !designs);
  const work = home?.projectTeam;
  usePoll(reload, work?.designs.some(isMoving) ?? false);
  const latest = work?.designs[0];
  const waiting = needingYou(work, unread);
  const first = waiting.find((each) => each.tasks.length > 0);
  const items = waiting.length + (asks?.length ?? 0);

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
    else onAsk?.(question);
  };
  return (
    <div className="hello">
      <section className="hello-start">
        <div className="ink-panel">
          <AssistantMark size={44} />
          <h1>
            Hi <em>{me.name.split(" ")[0]}.</em>
          </h1>
          <p className="hello-line">What are you designing?</p>
          <AskBox
            large
            prompt="Describe a solution, ask an architecture question or attach a design…"
            onAsk={onAsk && ask}
            onUpload={() => {
              setSending([]);
            }}
            onDraft={() => {
              draft();
            }}
            onFiles={setSending}
            onRequest={
              sees
                ? () => {
                    go("early-checks");
                  }
                : undefined
            }
          />
          {onAsk && (
            <Ideas
              ideas={[
                "Which standards cover customer data?",
                latest ? "Where's my latest design up to?" : "Which standards apply to AI agents?",
                "What's our standard for cloud hosting?",
              ]}
              onAsk={onAsk}
            />
          )}
        </div>
        {held?.[0] && (
          <p className="request-advice hello-ready">
            <b>
              {held.length === 1
                ? "One request is waiting on you."
                : `${String(held.length)} requests are waiting on you.`}
            </b>{" "}
            <a href={held.length === 1 ? href("early-checks", held[0].id) : href("early-checks")}>
              {held.length === 1 ? `Open ${held[0].title ?? held[0].id}` : "See them"}
            </a>
          </p>
        )}
        {ready?.[0] && (
          <p className="request-advice hello-ready">
            <b>
              {ready.length === 1 ? "One request is" : `${String(ready.length)} requests are`} paid
              for and ready to design.
            </b>{" "}
            <a href={ready.length === 1 ? href("early-checks", ready[0].id) : href("early-checks")}>
              {ready.length === 1 ? `Open ${ready[0].title ?? ready[0].id}` : "See them"}
            </a>
          </p>
        )}
        {(error ?? start.error) && <ErrorNotice>{error ?? start.error}</ErrorNotice>}
        {!me.teams.length && (
          // As when someone's first sign-in is with their work login.
          <Notice>
            You're not on a project team yet, so there are no designs here to see.{" "}
            {me.can.includes("people.manage") ? (
              <a href={href("settings", "people")}>Add yourself to one</a>
            ) : (
              "Ask an admin to add you to one"
            )}
            .
          </Notice>
        )}
        {items > 0 && (
          <section className="hello-needs" aria-labelledby="needs-you">
            <div className="hello-head">
              <h2 id="needs-you">Needs your attention</h2>
              {waiting.length > 0 && items > 1 && (
                <a href={href("requests")}>See all {count(items, "item")}</a>
              )}
            </div>
            {first && <ToDo {...first} />}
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
          </section>
        )}
        {work && drafts && <Mine work={work} drafts={drafts} said={first?.design.id} />}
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

/** What kind of thing it is, before the words that say what to do. */
const KIND: Record<TeamTask["kind"], string> = {
  "open-findings": "Review findings",
  "sent-back": "Changes requested",
  "add-parts": "Information needed",
  "fix-asked": "Fix requested",
  "go-live": "AI testing",
  condition: "Condition of approval",
};

/** The most serious thing the team has to do. */
function ToDo({ design, tasks: [task] }: NeedsYou) {
  if (!task) return null;
  return (
    <a
      className="hello-news needs"
      href={
        task.kind === "go-live"
          ? href("requests", design.id, "go-live")
          : href("requests", design.id)
      }
    >
      <CircleAlert size={17} strokeWidth={1.75} aria-hidden="true" />
      <span>
        <small>
          {KIND[task.kind]} · {refOf(design)}
        </small>
        <b>
          {design.name}: {lower(needs(task, design))}
        </b>
      </span>
      <span className="hello-go">
        Open
        <ArrowRight size={15} strokeWidth={1.75} aria-hidden="true" />
      </span>
    </a>
  );
}

/** What a reviewer wrote to the team. It opens the conversation, where they answer. */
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
      <Avatar name={latest.by} />
      <span>
        <small>
          {latest.comment ? "Comment" : "Message"} from {latest.by} · {latest.design.name},{" "}
          {latest.design.id}
          {more > 0 && `, and ${count(more, "more message")}`}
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

/** Their latest few, submitted or still being written. With more to show, the one said above isn't said twice. */
function Mine({
  work: { designs, waiting },
  drafts,
  said,
}: {
  work: Work;
  drafts: readonly DraftRow[];
  said: string | undefined;
}) {
  const task = (id: string) => waiting.find((each) => each.design.id === id);
  const few = drafts.length + designs.length <= SHOWN;
  const rows = [
    ...drafts.map((each) => ({ at: each.at, id: each.id, row: <Unsent draft={each} /> })),
    ...designs
      .filter((each) => few || each.id !== said)
      .map((each) => ({
        at: each.submittedAt,
        id: each.id,
        row: <Row design={each} task={task(each.id)} />,
      })),
  ]
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, SHOWN);
  if (!rows.length) {
    return (
      <>
        <div className="hello-head">
          <h2>How a review works</h2>
        </div>
        <ol className="hello-first">
          <li>
            <b>Submit your design</b>
            <small>Upload what you have, or draft it with the desk.</small>
          </li>
          <li>
            <b>AI review</b>
            <small>Five AI reviewers check it against your organisation's standards.</small>
          </li>
          <li>
            <b>Human decision</b>
            <small>A human reviewer approves it, or asks for changes.</small>
          </li>
        </ol>
      </>
    );
  }
  return (
    <>
      <div className="hello-head">
        <h2>Your solution designs</h2>
        <a href={href("requests")}>See all</a>
      </div>
      <ul className="hello-designs" aria-label="Your solution designs">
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
          {draft.of ? `${draft.of} · Next version` : "Draft"} · Changed {day(draft.at)}
          {draft.by && `, shared by ${draft.by}`}
        </small>
      </span>
      <small className="hello-step">Not submitted yet</small>
      <span className="hello-where">{draftNeeds(draft)}</span>
      <ArrowRight size={15} strokeWidth={1.75} aria-hidden="true" />
    </a>
  );
}

function Row({ design, task }: { design: DesignSummary; task: TeamTask | undefined }) {
  return (
    <a href={href("requests", design.id)}>
      <span className="hello-name">
        <b>{design.name}</b>
        <small>
          {refOf(design)} · Submitted {day(design.submittedAt)}
        </small>
      </span>
      <StageLine stages={stagesOf(design.status)} done="Review finished" />
      <span
        className={
          task
            ? "hello-where needs"
            : design.column === "signed"
              ? "hello-where done"
              : "hello-where"
        }
      >
        {task
          ? needs(task, design)
          : design.column === "signed"
            ? design.status.says
            : design.who.says}
      </span>
      <ArrowRight size={15} strokeWidth={1.75} aria-hidden="true" />
    </a>
  );
}

import { AssistantMark, ErrorNotice, Notice } from "@arch-desk/ui";
import {
  ArrowRight,
  BookOpen,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  FileText,
  ListChecks,
  type LucideIcon,
  MessageCircleQuestionMark,
} from "lucide-react";
import { type ReactNode, useState } from "react";
import type { Home } from "../api";
import { AskBox } from "../components/AskBox";
import { SubmitDesign } from "../components/SubmitDesign";
import { Strip } from "../components/WorkRows";
import { count, isMoving, standing } from "../design-words";
import type { PageProps } from "../menu";
import { href } from "../route";
import { useLoaded } from "../use-loaded";
import { usePoll } from "../use-poll";
import "./RequesterPage.css";

type Work = NonNullable<Home["projectTeam"]>;

/** The Requester portal's first page: say what you need, and see where your designs are up to. */
export function RequesterPage({ api, me, onAsk }: PageProps) {
  const { data: home, error, reload } = useLoaded(api.home.get);
  /** The files a new request starts with, or null while there isn't one. */
  const [sending, setSending] = useState<File[] | null>(null);
  const work = home?.projectTeam;
  usePoll(reload, work?.designs.some(isMoving) ?? false);
  const next = work?.waiting[0];
  const latest = work?.designs.find((each) => each.column !== "signed");
  const ideas: [LucideIcon, string][] = [
    [
      MessageCircleQuestionMark,
      latest ? `How is ${latest.name} going?` : "What happens to a design I send in?",
    ],
    [ListChecks, "What should a design have in it?"],
    [BookOpen, "Which rules must every design meet?"],
  ];
  return (
    <section className="hello">
      <AssistantMark size={44} />
      <h1>
        Hi <em>{me.name.split(" ")[0]}.</em>
      </h1>
      <p className="hello-line">What do you need reviewed?</p>
      {error && <ErrorNotice>{error}</ErrorNotice>}
      {!me.teams.length && (
        // As when someone's first sign-in is with their work login.
        <Notice>
          You're not on a project team yet, so there are no designs here to see. Ask an
          administrator to add you to one.
        </Notice>
      )}
      {next && (
        <a
          className="hello-news"
          href={href("requests", next.design.id, ...(next.kind === "go-live" ? ["go-live"] : []))}
        >
          <CircleAlert size={17} strokeWidth={1.75} aria-hidden="true" />
          <span>
            <b>{next.title}</b>
            <small>
              {next.design.name}. {next.detail}
            </small>
          </span>
          <span className="hello-go">
            Open
            <ArrowRight size={15} strokeWidth={1.75} aria-hidden="true" />
          </span>
        </a>
      )}
      <AskBox
        large
        prompt="Ask anything, or drop in a design"
        onAsk={onAsk}
        onNew={() => {
          setSending([]);
        }}
        onFiles={setSending}
      />
      <ul className="hello-ideas" aria-label="Ideas">
        {ideas.map(([Icon, words]) => (
          <li key={words}>
            <button
              type="button"
              onClick={() => {
                onAsk(words);
              }}
            >
              <Icon size={18} strokeWidth={1.75} aria-hidden="true" />
              {words}
            </button>
          </li>
        ))}
      </ul>
      {work && work.designs.length > 0 && <Glance work={work} />}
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
    </section>
  );
}

/** Three cards: what's in progress, what the team has to do, and what's signed. */
function Glance({ work: { designs, waiting } }: { work: Work }) {
  const going = designs.filter((each) => each.column !== "signed");
  const signed = designs.filter((each) => each.column === "signed");
  const latest = going[0];
  const at = latest && standing(latest, false);
  const asking = new Set(waiting.map((each) => each.design.id)).size;
  return (
    <>
      <h2>At a glance</h2>
      <ul className="glance">
        <Card icon={FileText} label="Designs" to={href("requests")}>
          <b>{going.length ? `${String(going.length)} in progress` : "All finished"}</b>
          {latest && at && (
            <>
              <small>
                {latest.name}. {at.stageSays}
              </small>
              {/* The three stages to a signature. Go-live testing isn't one of them. */}
              <Strip at={at} aiSystem={false} says={false} />
            </>
          )}
        </Card>
        <Card icon={CircleAlert} label="Needs you" to={href("requests")}>
          <b>{waiting.length ? count(waiting.length, "thing") : "Nothing right now"}</b>
          <small>
            {waiting.length ? `On ${count(asking, "design")}` : "We'll say so here when it does."}
          </small>
        </Card>
        <Card
          icon={CircleCheck}
          label="Signed"
          to={signed.length === 1 && signed[0] ? href("requests", signed[0].id) : href("requests")}
        >
          <b>{signed.length ? count(signed.length, "design") : "None yet"}</b>
          <small>{signed[0]?.name ?? "A named architect signs each one."}</small>
        </Card>
      </ul>
    </>
  );
}

function Card({
  icon: Icon,
  label,
  to,
  children,
}: {
  icon: LucideIcon;
  label: string;
  to: string;
  children: ReactNode;
}) {
  return (
    <li>
      <a href={to}>
        <span className="glance-label">
          <Icon size={16} strokeWidth={1.75} aria-hidden="true" />
          {label}
          <ChevronRight size={15} strokeWidth={1.75} aria-hidden="true" />
        </span>
        {children}
      </a>
    </li>
  );
}

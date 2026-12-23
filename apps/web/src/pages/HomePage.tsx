import { ErrorNotice, Loading, PageHeader, Skeleton } from "@arch-desk/ui";
import type { Home } from "../api";
import { ListHead, WorkRows } from "../components/WorkRows";
import { greeting } from "../greeting";
import type { PageProps } from "../menu";
import { href } from "../route";
import { useLoaded } from "../use-loaded";
import { POLL_MS, usePoll } from "../use-poll";
import { Brief } from "./home/Brief";
import { type Figure, Figures } from "./home/Figures";
import { JustFinished } from "./home/JustFinished";
import { waitingRows } from "./home/waiting";
import "./HomePage.css";

/** With little waiting on a tall window, there's room to show what the agents finished too. */
const hasRoom = (waiting: number) => !waiting || (waiting <= 4 && window.innerHeight >= 1000);

/** The Architect portal's first page: what needs this person today. */
export function HomePage({ api, me }: PageProps) {
  const { data: home, error, reload } = useLoaded(api.home.get);
  const today = home?.namedArchitect;
  // A team can write at any time. Agents at work are worth a closer look.
  usePoll(reload, Boolean(today), today?.figures.underWay ? POLL_MS : 30_000);
  return (
    <>
      <PageHeader {...greeting(me.name)} />
      {error ? (
        <ErrorNotice>{error}</ErrorNotice>
      ) : !home ? (
        <>
          <Loading>Loading what&apos;s waiting…</Loading>
          <Skeleton rows={4} />
        </>
      ) : (
        today && <Today today={today} finished={home.justFinished} />
      )}
    </>
  );
}

function Today({
  today,
  finished,
}: {
  today: NonNullable<Home["namedArchitect"]>;
  finished: Home["justFinished"];
}) {
  const waiting = waitingRows(today);
  return (
    <>
      <Brief today={today} first={waiting[0]} />
      <Figures items={figuresFor(today.figures)} />
      <ListHead
        title="Waiting on you"
        waiting={waiting.length}
        {...(waiting.length > 1 && { note: "most urgent first" })}
      />
      {waiting.length ? (
        <WorkRows label="Waiting on you" rows={waiting} firstUp />
      ) : (
        <p className="home-none">
          Designs to sign, messages from teams and exceptions about to end show up here.
        </p>
      )}
      <JustFinished items={finished} open={hasRoom(waiting.length)} />
    </>
  );
}

/** What the brief above them doesn't say already. */
const figuresFor = ({
  underWay,
  stuck,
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
    n: signedThisMonth,
    says: `${signedThisMonth === 1 ? "decision" : "decisions"} signed this month`,
    to: href("decisions"),
  },
];

import {
  Button,
  EmptyState,
  ErrorNotice,
  Loading,
  Notice,
  PageHeader,
  Skeleton,
} from "@arch-desk/ui";
import { Fragment, useCallback, useState } from "react";
import type { WorkRequestSummary } from "../api";
import { StageLine } from "../components/Stages";
import { ListHead, type Work, WorkRows } from "../components/WorkRows";
import type { PageProps } from "../menu";
import { go, href } from "../route";
import { useChange, useLoaded } from "../use-loaded";
import { ago, day } from "../when";
import { RequestPage } from "./early-check/RequestPage";
import "./early-check/early-check.css";
import {
  type Group,
  groupOf,
  KINDS,
  nextOf,
  phasesOf,
  seesRequests,
  stateOf,
} from "./early-check/words";

/** Check a request, and every request this person can see. #/early-checks/<id> is one request's page. */
export function EarlyChecksPage(props: PageProps) {
  if (!seesRequests(props.me)) {
    return <Notice>Checking a request is switched off. Ask an admin to turn it on.</Notice>;
  }
  // A person who only checks requests has this as their Home, at another address.
  const [id] = props.path;
  return id ? <RequestPage key={id} {...props} id={id} /> : <All {...props} />;
}

/** Each says where they come into the lifecycle, and what they do there. */
const OPENERS = {
  backs: {
    asks: "What should go ahead",
    says: "People have asked you to sponsor these. Decide which ones go ahead, then sign the business case for each, or write it yourself.",
    none: "Each one shows here once someone sends it to you.",
  },
  writes: {
    asks: "What's worth paying for",
    says: "A sponsor has backed these. Pick one up, check Claude's draft, work out the numbers and send it to be signed.",
    none: "Each one shows here once its sponsor backs it.",
  },
  runs: {
    asks: "What's ready to start",
    says: "The money for these is approved. Pick one up with its starter pack, then record the team, the signed plan and the money being released.",
    none: "Each one shows here once its money is approved.",
  },
  builds: {
    asks: "What's ready to build",
    says: "The designs for these are signed. Pick one up with its build pack, show each condition is met, and put it live once it's all confirmed.",
    none: "Each one shows here once its design is signed.",
  },
};

function All({ api, me }: PageProps) {
  const { data: requests, error } = useLoaded(api.requests.list);
  const checks = me.can.includes("requests.check");
  const backs = me.can.includes("requests.back");
  const writes = me.can.includes("cases.queue");
  const runs = me.can.includes("projects.run");
  const builds = me.can.includes("builds.run");
  const reads = me.can.includes("audit.read");
  /** What someone who came for other people's requests does with them. */
  const opener = backs
    ? OPENERS.backs
    : writes
      ? OPENERS.writes
      : runs
        ? OPENERS.runs
        : builds
          ? OPENERS.builds
          : null;
  /** They came to do someone else's request, so raising their own is behind a button. */
  const [raising, setRaising] = useState(false);
  const titles: [Group, string][] = [
    ["waiting", "Waiting on you"],
    ["queue", "Ready to write up"],
    ["designs", "Ready to design"],
    [
      "takes",
      builds && !runs ? "Ready to build" : runs && !builds ? "Ready to plan" : "Ready to pick up",
    ],
    ["yours", "Your requests"],
    ["backs", "You sponsor"],
    ["writes", "Cases you wrote"],
    ["others", reads ? "Every request" : "You follow"],
  ];
  return (
    <div className="requests-all">
      {checks && (raising || (!opener && !reads)) ? (
        <Start api={api.requests} name={me.name} />
      ) : opener ? (
        <div className="ink-panel requests-start">
          <h1>
            {opener.asks}, <em>{me.name.split(" ")[0]}?</em>
          </h1>
          <p>{opener.says}</p>
          {checks && (
            <div>
              <Button
                onClick={() => {
                  setRaising(true);
                }}
              >
                Raise a request
              </Button>
            </div>
          )}
        </div>
      ) : (
        <PageHeader
          title="Requests"
          line="Every request people have raised: what's with a sponsor, what went ahead, what was reused and what stopped."
        />
      )}
      {error ? (
        <ErrorNotice>{error}</ErrorNotice>
      ) : !requests ? (
        <>
          <Loading>Loading the requests…</Loading>
          <Skeleton rows={3} />
        </>
      ) : !requests.length ? (
        <EmptyState title="No requests yet.">
          {opener
            ? opener.none
            : checks && !reads
              ? "Each one you check shows here."
              : "Each one shows here once it's with a sponsor."}
        </EmptyState>
      ) : (
        <>
          {titles.map(([group, title]) => {
            const rows = requests.filter((each) => groupOf(each) === group);
            if (!rows.length) return null;
            const first = group === "waiting";
            return (
              <Fragment key={group}>
                <ListHead title={title} waiting={first ? rows.length : undefined} />
                <WorkRows label={title} rows={rows.map(requestRow)} firstUp={first} />
              </Fragment>
            );
          })}
        </>
      )}
    </div>
  );
}

/** One request as a row, laid out like a system on Go-live. */
function requestRow(request: WorkRequestSummary): Work {
  const { says, tone } = stateOf(request);
  const phases = phasesOf(request);
  return {
    key: request.id,
    href: href("early-checks", request.id),
    id: request.id,
    title: request.title ?? request.words,
    sub: `${KINDS[request.kind].says}${request.size ? `, ${request.size}` : ""}, from ${request.own ? "you" : request.by}, ${day(request.at)}`,
    why: nextOf(request),
    by: ago(request.at),
    stage: phases ? <StageLine stages={phases} /> : <small>Closed in Initiate</small>,
    badge: { tone, says },
  };
}

/** One to try, for someone who only wants to see how it goes. */
const EXAMPLE =
  "Staff type each customer's change of address into three systems, about 200 times a day, and it takes about 10 minutes each time";

function Start({ api, name }: { api: PageProps["api"]["requests"]; name: string }) {
  const [words, setWords] = useState("");
  const { busy, error, run } = useChange();
  const start = useCallback(() => {
    if (!words.trim() || busy) return;
    void run(async () => {
      go("early-checks", await api.start(words.trim()));
    });
  }, [api, busy, run, words]);
  return (
    <form
      className="ink-panel requests-start"
      onSubmit={(event) => {
        event.preventDefault();
        start();
      }}
    >
      <h1>
        What would you like to change, <em>{name.split(" ")[0]}?</em>
      </h1>
      <p>
        A problem to fix, a tool to buy, or a system to replace or retire. Say it in your own words,
        and you&apos;ll be asked for anything missing, one question at a time.
      </p>
      <textarea
        aria-label="What would you like to change?"
        rows={3}
        maxLength={2000}
        placeholder={`${EXAMPLE}…`}
        value={words}
        onChange={(event) => {
          setWords(event.target.value);
        }}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
          event.preventDefault();
          start();
        }}
      />
      <div>
        <Button type="submit" disabled={busy || !words.trim()}>
          {busy ? "Starting…" : "Start"}
        </Button>
        {!words && (
          <button
            type="button"
            className="requests-sample"
            onClick={() => {
              setWords(EXAMPLE);
            }}
          >
            Try an example
          </button>
        )}
      </div>
      {error && <ErrorNotice>{error}</ErrorNotice>}
    </form>
  );
}

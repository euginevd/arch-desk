import {
  Button,
  EmptyState,
  ErrorNotice,
  Loading,
  Notice,
  PageHeader,
  Skeleton,
} from "@arch-desk/ui";
import { useCallback, useState } from "react";
import type { WorkRequestSummary } from "../api";
import { StageLine } from "../components/Stages";
import { ListHead, type Work, WorkRows } from "../components/WorkRows";
import type { PageProps } from "../menu";
import { go, href } from "../route";
import { useChange, useLoaded } from "../use-loaded";
import { ago, day } from "../when";
import { RequestPage } from "./early-check/RequestPage";
import "./early-check/early-check.css";
import { KINDS, nextOf, phasesOf, seesRequests, stateOf } from "./early-check/words";

/** Check a request, and every request this person can see. #/early-checks/<id> is one request's page. */
export function EarlyChecksPage(props: PageProps) {
  if (!seesRequests(props.me)) {
    return <Notice>Checking a request is switched off. Ask an admin to turn it on.</Notice>;
  }
  // A person who only checks requests has this as their Home, at another address.
  const [id] = props.path;
  return id ? <RequestPage key={id} {...props} id={id} /> : <All {...props} />;
}

function All({ api, me }: PageProps) {
  const { data: requests, error } = useLoaded(api.requests.list);
  const checks = me.can.includes("requests.check");
  const backs = me.can.includes("requests.back");
  const waiting = requests?.filter((each) => each.waits || each.asks === "you") ?? [];
  const others = requests?.filter((each) => !each.waits && each.asks !== "you") ?? [];
  return (
    <div className="requests-all">
      {checks ? (
        <Start api={api.requests} name={me.name} />
      ) : backs ? (
        <div className="ink-panel requests-start">
          <h1>
            What should go ahead, <em>{me.name.split(" ")[0]}?</em>
          </h1>
          <p>
            People have asked you to sponsor these. For each one, see what it&apos;s worth,
            what&apos;s already there and what could stop it, then decide.
          </p>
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
          {checks
            ? "Each one you check shows here."
            : backs
              ? "Each one shows here once someone sends it to you."
              : "Each one shows here once it's with a sponsor."}
        </EmptyState>
      ) : (
        <>
          {waiting.length > 0 && (
            <>
              <ListHead title="Waiting on you" waiting={waiting.length} />
              <WorkRows label="Waiting on you" rows={waiting.map(requestRow)} firstUp />
            </>
          )}
          {others.length > 0 && (
            <>
              <ListHead
                title={checks ? "Your requests" : backs ? "You've answered" : "Every request"}
              />
              <WorkRows label="Requests" rows={others.map(requestRow)} />
            </>
          )}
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
  "About 500 anti-money laundering (AML) alerts come in a day, and most of our time goes on gathering the evidence for each one";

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

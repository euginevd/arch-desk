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
import type { RequestKind, WorkRequestSummary } from "../api";
import { ListHead, type Work, WorkRows } from "../components/WorkRows";
import type { PageProps } from "../menu";
import { go, href } from "../route";
import { useChange, useLoaded } from "../use-loaded";
import { ago, day } from "../when";
import { RequestPage } from "./early-check/RequestPage";
import "./early-check/early-check.css";
import { KINDS, nextOf, seesRequests, stateOf } from "./early-check/words";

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
  const waiting = requests?.filter((each) => each.waits) ?? [];
  const others = requests?.filter((each) => !each.waits) ?? [];
  return (
    <div className="requests-all">
      {checks ? (
        <Start api={api.requests} name={me.name} />
      ) : (
        <PageHeader
          title="Requests"
          line={
            backs
              ? "What people have asked you to back."
              : "Every request people have raised: what's with a sponsor, what went ahead, what was reused and what stopped."
          }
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
  return {
    key: request.id,
    href: href("early-checks", request.id),
    id: request.id,
    title: request.words,
    sub: `${KINDS[request.kind].says}${request.size ? `, ${request.size}` : ""}, from ${request.own ? "you" : request.by}, ${day(request.at)}`,
    why: nextOf(request),
    by: ago(request.at),
    badge: { tone, says },
  };
}

function Start({ api, name }: { api: PageProps["api"]["requests"]; name: string }) {
  const [kind, setKind] = useState<RequestKind>("new");
  const [words, setWords] = useState("");
  const { busy, error, run } = useChange();
  const start = useCallback(
    () =>
      void run(async () => {
        go("early-checks", await api.start({ kind, words: words.trim() }));
      }),
    [api, kind, run, words],
  );
  return (
    <form
      className="ink-panel requests-start"
      onSubmit={(event) => {
        event.preventDefault();
        if (words.trim()) start();
      }}
    >
      <h1>
        What do you need, <em>{name.split(" ")[0]}?</em>
      </h1>
      <p>
        Pick what it is, then say it in your own words. You&apos;ll see what we already have, which
        rules apply and who has to approve it.
      </p>
      <fieldset className="requests-kinds">
        <legend>What kind of request is it?</legend>
        {(Object.keys(KINDS) as RequestKind[]).map((each) => (
          <label key={each}>
            <input
              type="radio"
              name="kind"
              checked={kind === each}
              onChange={() => {
                setKind(each);
              }}
            />
            {KINDS[each].says}
          </label>
        ))}
      </fieldset>
      <textarea
        aria-label="Your request"
        rows={3}
        maxLength={2000}
        placeholder={`${KINDS[kind].example}…`}
        value={words}
        onChange={(event) => {
          setWords(event.target.value);
        }}
      />
      <div>
        <Button type="submit" disabled={busy || !words.trim()}>
          {busy ? "Checking…" : "Check this request"}
        </Button>
        {!words && (
          <button
            type="button"
            className="requests-sample"
            onClick={() => {
              setWords(KINDS[kind].example);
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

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
import type { IdeaSummary } from "../api";
import { ListHead, type Work, WorkRows } from "../components/WorkRows";
import type { PageProps } from "../menu";
import { go, href } from "../route";
import { useChange, useLoaded } from "../use-loaded";
import { ago, day } from "../when";
import { IdeaPage } from "./ideas/IdeaPage";
import "./ideas/ideas.css";
import { nextOf, seesIdeas, stateOf } from "./ideas/words";

const SAMPLE =
  "AI agents that gather the evidence for each anti-money laundering (AML) alert, so an analyst can decide it faster";

/** Check an idea, and every idea this person can see. #/ideas/<id> is one idea's page. */
export function IdeasPage(props: PageProps) {
  if (!seesIdeas(props.me)) {
    return <Notice>Checking an idea is switched off. Ask an admin to turn it on.</Notice>;
  }
  // A person who only checks ideas has this as their Home, at another address.
  const [id] = props.path;
  return id ? <IdeaPage key={id} {...props} id={id} /> : <All {...props} />;
}

function All({ api, me }: PageProps) {
  const { data: ideas, error } = useLoaded(api.ideas.list);
  const checks = me.can.includes("ideas.check");
  const waiting = ideas?.filter((each) => each.waits) ?? [];
  const others = ideas?.filter((each) => !each.waits) ?? [];
  return (
    <div className="ideas-all">
      {checks ? (
        <Start api={api.ideas} name={me.name} />
      ) : (
        <PageHeader
          title="Ideas"
          line="Every idea people have checked: what's with a sponsor, what went ahead, what was reused and what stopped."
        />
      )}
      {error ? (
        <ErrorNotice>{error}</ErrorNotice>
      ) : !ideas ? (
        <>
          <Loading>Loading the ideas…</Loading>
          <Skeleton rows={3} />
        </>
      ) : !ideas.length ? (
        <EmptyState title="No ideas yet.">
          {checks
            ? "Each one you check shows here."
            : "Each one shows here once it's with a sponsor."}
        </EmptyState>
      ) : (
        <>
          {waiting.length > 0 && (
            <>
              <ListHead title="Waiting on you" waiting={waiting.length} />
              <WorkRows label="Waiting on you" rows={waiting.map(ideaRow)} firstUp />
            </>
          )}
          {others.length > 0 && (
            <>
              <ListHead title={checks ? "Your ideas" : "Every idea"} />
              <WorkRows label="Ideas" rows={others.map(ideaRow)} />
            </>
          )}
        </>
      )}
    </div>
  );
}

/** One idea as a row, laid out like a system on Go-live. */
function ideaRow(idea: IdeaSummary): Work {
  const { says, tone } = stateOf(idea);
  return {
    key: idea.id,
    href: href("ideas", idea.id),
    id: idea.id,
    title: idea.words,
    sub: `${idea.own ? "You" : idea.by}, ${day(idea.at)}`,
    why: nextOf(idea),
    by: ago(idea.at),
    badge: { tone, says },
  };
}

function Start({ api, name }: { api: PageProps["api"]["ideas"]; name: string }) {
  const [words, setWords] = useState("");
  const { busy, error, run } = useChange();
  const start = useCallback(
    () =>
      void run(async () => {
        go("ideas", await api.start(words.trim()));
      }),
    [api, run, words],
  );
  return (
    <form
      className="ink-panel ideas-start"
      onSubmit={(event) => {
        event.preventDefault();
        if (words.trim()) start();
      }}
    >
      <h1>
        What&apos;s your idea, <em>{name.split(" ")[0]}?</em>
      </h1>
      <p>
        Say it in your own words. You&apos;ll see what we already have, which rules apply and who
        has to approve it.
      </p>
      <textarea
        aria-label="Your idea"
        rows={3}
        maxLength={2000}
        placeholder={`${SAMPLE}…`}
        value={words}
        onChange={(event) => {
          setWords(event.target.value);
        }}
      />
      <div>
        <Button type="submit" disabled={busy || !words.trim()}>
          {busy ? "Checking…" : "Check this idea"}
        </Button>
        {!words && (
          <button
            type="button"
            className="ideas-sample"
            onClick={() => {
              setWords(SAMPLE);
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

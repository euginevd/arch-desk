import { Badge, Button, ErrorNotice, Loading, Notice, PageHeader, Skeleton } from "@arch-desk/ui";
import { ArrowRight } from "lucide-react";
import { useCallback, useState } from "react";
import type { PageProps } from "../menu";
import { go, href } from "../route";
import { useChange, useLoaded } from "../use-loaded";
import { day } from "../when";
import { IdeaPage } from "./ideas/IdeaPage";
import "./ideas/ideas.css";
import { seesIdeas, stateOf } from "./ideas/words";

const SAMPLE = "An assistant that answers claims staff's questions about our policies";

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
  // What's waiting on an architect comes first for whoever can sign it.
  const signs = me.can.includes("ideas.decide");
  const rows = [...(ideas ?? [])].sort((a, b) =>
    signs ? Number(b.status === "sent") - Number(a.status === "sent") : 0,
  );
  return (
    <div className="ideas-all">
      {checks ? (
        <Start api={api.ideas} name={me.name} />
      ) : (
        <PageHeader
          title="Ideas"
          line="Every idea people have checked: what's waiting for an answer, what went ahead, what was reused and what stopped."
        />
      )}
      {error ? (
        <ErrorNotice>{error}</ErrorNotice>
      ) : !ideas ? (
        <>
          <Loading>Loading the ideas…</Loading>
          <Skeleton rows={3} />
        </>
      ) : (
        <section aria-labelledby="ideas-list">
          <h2 id="ideas-list">{checks ? "Ideas so far" : `${String(rows.length)} so far`}</h2>
          {rows.length ? (
            <ul className="ideas-list">
              {rows.map((each) => {
                const { says, tone } = stateOf(each);
                return (
                  <li key={each.id}>
                    <a href={href("ideas", each.id)}>
                      <span>
                        <b>{each.words}</b>
                        <small>
                          {each.id} · {each.own ? "You" : each.by} · {day(each.at)}
                        </small>
                      </span>
                      <Badge tone={tone}>{says}</Badge>
                      <ArrowRight size={15} strokeWidth={1.75} aria-hidden="true" />
                    </a>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="muted">None yet.</p>
          )}
        </section>
      )}
    </div>
  );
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

import {
  Avatar,
  Button,
  EmptyState,
  ErrorNotice,
  Field,
  IconButton,
  LinkButton,
  Loading,
  Textarea,
} from "@arch-desk/ui";
import { X } from "lucide-react";
import { type ReactNode, useCallback, useEffect, useRef } from "react";
import type { DesignFinding, FindingQuestion, ReviewApi, ReviewedDesign, Wrote } from "../../api";
import { AgentIcon } from "../../components/AgentIcon";
import { href } from "../../route";
import { useChange, useLoaded } from "../../use-loaded";
import { usePoll } from "../../use-poll";
import { Comment } from "./Comment";
import { Markdown } from "./Markdown";
import { ASKED } from "./Questions";
import { useComments } from "./use-comments";
import { agentLabel, at, type May } from "./words";

/** Someone may answer while the page is open. */
const EVERY_MS = 15_000;
const MOST = 2000;

interface Said {
  key: string;
  at: string;
  who: string;
  /** Whose initials show, when `who` isn't a name. */
  face?: string;
  /** Set when an agent said it. */
  agent?: string;
  does: string;
  words: ReactNode;
  /** What it's about: a finding on this version, or on another. */
  about?: ReactNode;
  /** Set on what a person wrote on the design, for a link to it. */
  id?: string;
  mine?: boolean;
}

/** A message being written. */
export interface Writing {
  words: string;
  about: DesignFinding | null;
  /** Set when someone pressed Reply, so the box takes the focus. */
  reply?: number;
}
type Open = (finding: DesignFinding) => void;

/** What people did on this version, which the page has already. */
function done({ review, decision }: ReviewedDesign, onOpen: Open): Said[] {
  const said: Said[] = [];
  for (const finding of review?.findings ?? []) {
    const { claim } = finding;
    if (claim) {
      said.push({
        key: `claim ${finding.id}`,
        at: claim.at,
        who: claim.by,
        does: `marked it fixed on version ${String(claim.version)}`,
        words: <p>{claim.note}</p>,
        about: <About finding={finding} onOpen={onOpen} />,
      });
    }
  }
  const decided = decision?.decided;
  if (decided) {
    said.push({
      key: "decided",
      at: decided.at,
      who: decided.by,
      does:
        { "sent-back": "requested changes", rejected: "rejected it" }[decision.status as string] ??
        "signed it",
      words: <p>{decided.reasons}</p>,
    });
  }
  return said;
}

/** A question to an agent, and what it answered. */
function asked(finding: DesignFinding, each: FindingQuestion, onOpen: Open): Said[] {
  const about = <About finding={finding} onOpen={onOpen} />;
  return [
    {
      key: each.id,
      at: each.askedAt,
      who: each.askedBy,
      does: `asked the ${agentLabel(each.agent).toLowerCase()}`,
      words: <p>{each.question ?? ASKED[each.about]}</p>,
      about,
    },
    {
      key: `${each.id} answer`,
      at: each.endedAt ?? each.askedAt,
      who: agentLabel(each.agent),
      agent: each.agent,
      does: each.status === "waiting" ? "is reading the design again" : "answered",
      words: each.answer ? (
        <Markdown text={each.answer} />
      ) : each.status === "failed" ? (
        <p>{each.problem ?? "It couldn't answer."}</p>
      ) : null,
      about,
    },
  ];
}

interface MessagesProps {
  api: ReviewApi;
  page: ReviewedDesign;
  may: May;
  /** The page it's under, for a link to a finding on another version. */
  base: string;
  /** The message the address names. */
  linked: string | null;
  writing: Writing;
  onWriting: (writing: Writing) => void;
  /** This person has read what's here. */
  onRead: () => void;
  /** There are more or fewer than the page says. */
  onStale: () => Promise<void>;
  onOpen: Open;
}

/** Everything said about this design, oldest first, and a place to write at the end. */
export function Messages(props: MessagesProps) {
  const { api, page, may, base, linked, writing, onWriting, onRead, onStale, onOpen } = props;
  const reviewId = page.review?.id;
  const ids = (page.review?.findings ?? [])
    .filter((each) => each.questions > 0)
    .map((each) => each.id)
    .join(" ");
  const loadAsked = useCallback(async () => {
    const wanted = reviewId && ids ? ids.split(" ") : [];
    const got = await Promise.all(wanted.map((id) => api.questions(reviewId ?? "", id)));
    return got.map((each, i) => ({ id: wanted[i], questions: each.questions }));
  }, [api, reviewId, ids]);
  const questions = useLoaded(loadAsked);
  const loadWrote = useCallback(() => api.messages(page.id), [api, page.id]);
  const { data: wrote, error, reload } = useLoaded(loadWrote);
  usePoll(reload, wrote !== null, EVERY_MS);
  const comments = useComments(api, page, onRead, may.comments);

  // Seeing them here is reading them.
  const last = wrote?.some((each) => each.unread) ? wrote.at(-1)?.id : undefined;
  useEffect(() => {
    if (last) api.readMessages(page.id, last).then(onRead, () => undefined);
  }, [api, page.id, last, onRead]);
  // One that came in while this was open isn't in the tab's count yet.
  const count = wrote?.length;
  const notes = comments.list?.reduce((n, each) => n + each.notes.length, 0);
  useEffect(() => {
    const stale =
      (count !== undefined && count !== page.messages) ||
      (notes !== undefined && notes !== page.comments);
    if (stale) onStale().catch(() => undefined);
  }, [count, notes, page.messages, page.comments, onStale]);

  const named = useRef<HTMLLIElement>(null);
  const ready = wrote !== null && questions.data !== null && comments.list !== null;
  useEffect(() => {
    if (!ready) return;
    named.current?.scrollIntoView({ block: "center" });
    named.current?.focus({ preventScroll: true });
  }, [ready, linked]);

  const says = (each: Wrote): Said => ({
    key: each.id,
    id: each.id,
    at: each.at,
    mine: each.mine,
    who: each.mine ? "You" : each.by,
    face: each.by,
    does: each.side === "team" ? `for ${page.team.name}` : "as the reviewer",
    words: <p>{each.words}</p>,
    about: each.finding && (
      <WroteAbout finding={each.finding} page={page} base={base} onOpen={onOpen} />
    ),
  });
  const all = [
    ...(wrote ?? []).map(says),
    ...(questions.data ?? []).flatMap(({ id, questions: each }) => {
      const finding = page.review?.findings.find((one) => one.id === id);
      return finding ? each.flatMap((one) => asked(finding, one, onOpen)) : [];
    }),
    // A comment and its replies stay together, where the last of them was written.
    ...(comments.list ?? []).map((each): Said => {
      const first = each.notes[0];
      return {
        key: each.id,
        at: each.notes.at(-1)?.at ?? "",
        who: first?.mine ? "You" : (first?.by ?? ""),
        ...(first && { face: first.by }),
        does: "commented on the design",
        words: null,
        about: (
          <Comment
            comment={each}
            comments={comments}
            canWrite={may.write}
            link={
              each.place?.section && (
                <a
                  className="small"
                  href={
                    page.shown === page.version
                      ? href(base, page.id, "comments", each.id)
                      : href(base, page.id, String(page.shown), "comments", each.id)
                  }
                >
                  See it in the design
                </a>
              )
            }
          />
        ),
      };
    }),
    ...done(page, onOpen),
  ].sort((a, b) => a.at.localeCompare(b.at));
  const problem = error ?? questions.error ?? comments.error;
  return (
    <>
      {problem && <ErrorNotice>{problem}</ErrorNotice>}
      {!ready && !problem && <Loading>Loading the messages…</Loading>}
      {ready && !all.length && (
        <EmptyState title="No messages yet.">
          What {may.own ? "you and the reviewer" : "you and the team"} write shows here, with
          questions to the agents and their answers.
        </EmptyState>
      )}
      <ol className="said" aria-label="Messages">
        {all.map((each) => (
          <li
            key={each.key}
            ref={each.id && each.id === linked ? named : undefined}
            tabIndex={each.id && each.id === linked ? -1 : undefined}
            className={each.id && each.id === linked ? "said-named" : undefined}
          >
            {each.agent ? (
              <AgentIcon agent={each.agent} />
            ) : (
              <Avatar name={each.face ?? each.who} />
            )}
            <div>
              <p className="said-by">
                <b>{each.who}</b> {each.does}
                {each.agent && <span className="said-agent">Agent</span>}
                {!each.agent && <time dateTime={each.at}>{at(each.at)}</time>}
              </p>
              {each.about}
              {each.words && (
                <div className={each.mine ? "said-words said-mine" : "said-words"}>
                  {each.words}
                </div>
              )}
            </div>
          </li>
        ))}
      </ol>
      {may.write && (
        <Composer
          api={api}
          page={page}
          to={may.own ? "the reviewer" : `${page.submittedBy.name} and the team`}
          back={may.own && page.decision?.status === "sent-back"}
          writing={writing}
          onWriting={onWriting}
          onSent={async () => {
            await Promise.all([reload(), onStale()]);
          }}
        />
      )}
    </>
  );
}

interface ComposerProps {
  api: ReviewApi;
  page: ReviewedDesign;
  /** Who reads it. */
  to: string;
  /** Changes were requested, and this is the team that makes them. */
  back: boolean;
  writing: Writing;
  onWriting: (writing: Writing) => void;
  onSent: () => Promise<unknown>;
}

function Composer({ api, page, to, back, writing, onWriting, onSent }: ComposerProps) {
  const { busy, error, run } = useChange();
  const box = useRef<HTMLTextAreaElement>(null);
  const { words, about, reply } = writing;
  const reviewId = page.review?.id;
  // Someone who came here to write about a finding can start typing.
  const aboutId = about?.id;
  useEffect(() => {
    if (aboutId || reply) box.current?.focus();
  }, [aboutId, reply]);
  const send = async () => {
    const sent = await run(() =>
      api.write(page.id, {
        words: words.trim(),
        ...(about && reviewId && { about: { review: reviewId, finding: about.id } }),
      }),
    );
    if (!sent) return;
    onWriting({ words: "", about: null });
    box.current?.focus();
    // It's sent. If this fails, the next look brings it in.
    await onSent().catch(() => undefined);
  };
  return (
    <form
      className="composer"
      onSubmit={(event) => {
        event.preventDefault();
        void send();
      }}
    >
      {about && (
        <p className="composer-about">
          <span>
            About {about.id}: {about.title}
          </span>
          <IconButton
            label={`Not about ${about.id}`}
            onClick={() => {
              onWriting({ words, about: null });
              box.current?.focus();
            }}
          >
            <X size={15} strokeWidth={1.75} aria-hidden="true" />
          </IconButton>
        </p>
      )}
      <Field
        label={
          back && page.decision?.decided ? `Reply to ${page.decision.decided.by}` : `Write to ${to}`
        }
        hint={
          back
            ? "A reply doesn't send the design back. Submit a revised design when it's ready."
            : page.decision?.decided
              ? "Agents don't read this, and the decision stays as it is."
              : "Agents don't read this. To ask one, open its finding."
        }
      >
        <Textarea
          ref={box}
          rows={3}
          required
          maxLength={MOST}
          value={words}
          onChange={(event) => {
            onWriting({ words: event.target.value, about });
          }}
        />
      </Field>
      <Button type="submit" variant="secondary" disabled={busy || !words.trim()}>
        Send
      </Button>
      {error && <ErrorNotice>{error}</ErrorNotice>}
    </form>
  );
}

function About({ finding, onOpen }: { finding: DesignFinding; onOpen: Open }) {
  return (
    <LinkButton
      className="small"
      onClick={() => {
        onOpen(finding);
      }}
    >
      {finding.title}
    </LinkButton>
  );
}

/** What a message is about. A finding on another version opens there, because ids start again. */
function WroteAbout({
  finding: { id, title, version },
  page,
  base,
  onOpen,
}: {
  finding: NonNullable<Wrote["finding"]>;
  page: ReviewedDesign;
  base: string;
  onOpen: Open;
}) {
  const here =
    version === page.shown ? page.review?.findings.find((each) => each.id === id) : undefined;
  if (here) {
    return (
      <LinkButton
        className="small"
        onClick={() => {
          onOpen(here);
        }}
      >
        About {id}: {title}
      </LinkButton>
    );
  }
  return (
    <a className="small" href={href(base, page.id, String(version), id)}>
      About {id} on version {version}: {title}
    </a>
  );
}

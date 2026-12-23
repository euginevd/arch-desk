import {
  Avatar,
  Badge,
  EmptyState,
  ErrorNotice,
  Loading,
  PageHeader,
  Skeleton,
} from "@arch-desk/ui";
import { ChevronRight, ListChecks } from "lucide-react";
import { useCallback, useState } from "react";
import type { Message } from "../api";
import { AgentIcon } from "../components/AgentIcon";
import type { PageProps } from "../menu";
import { href } from "../route";
import { useLoaded } from "../use-loaded";
import { usePoll } from "../use-poll";
import { ago, when } from "../when";
import "./MessagesPage.css";

/** New messages come in while the page is open. */
const EVERY_MS = 30_000;
const DAY_MS = 86_400_000;

/** What the agents and the architects have written to this person's teams, newest first. */
export function MessagesPage({ api, onRead }: PageProps) {
  // Opening the inbox reads it. What was new stays marked until the person leaves.
  const [was, setWas] = useState<ReadonlySet<string>>(new Set());
  const load = useCallback(async () => {
    const list = await api.messages.list();
    const ids = list.filter((each) => each.unread).map((each) => each.id);
    if (ids.length) {
      setWas((before) => new Set([...before, ...ids]));
      // One that didn't save is only still new next time.
      api.messages.read(ids).then(onRead, () => undefined);
    }
    return list;
  }, [api, onRead]);
  const { data: messages, error, reload } = useLoaded(load);
  usePoll(reload, messages !== null, EVERY_MS);
  const fresh = messages?.filter((each) => was.has(each.id)).length ?? 0;
  return (
    <div className="inbox">
      <PageHeader
        title="Messages"
        actions={fresh > 0 && <Badge tone="accent">{fresh} new</Badge>}
      />
      {error ? (
        <ErrorNotice>{error}</ErrorNotice>
      ) : !messages ? (
        <>
          <Loading>Loading your messages…</Loading>
          <Skeleton rows={5} />
        </>
      ) : messages.length ? (
        byDay(messages).map(([day, list]) => (
          <section key={day} aria-label={day}>
            <h2>{day}</h2>
            <ul className="inbox-list">
              {list.map((each) => (
                <li key={each.id}>
                  <Row message={each} fresh={was.has(each.id)} />
                </li>
              ))}
            </ul>
          </section>
        ))
      ) : (
        <EmptyState title="No messages yet">
          When you send in a design, the architects write to you here.
        </EmptyState>
      )}
    </div>
  );
}

/** The design, at the version and the finding it's about, or at what someone wrote on it. */
const link = ({ id, kind, design, version, finding }: Message) =>
  href(
    "requests",
    design.id,
    ...(kind === "message" ? ["messages", id.replace(/^message /, "")] : where(version, finding)),
  );
const where = (version: number | null, finding: string | null) => [
  ...(version === null ? [] : [String(version)]),
  ...(finding === null ? [] : [finding]),
];

/** "3 hours ago" for the last day, then the day and time. */
const sentAt = (at: string) => (Date.now() - Date.parse(at) < DAY_MS ? ago(at) : when(at));

function Row({ message, fresh }: { message: Message; fresh: boolean }) {
  const { from, design, title, words, at } = message;
  return (
    <a className={fresh ? "inbox-row fresh" : "inbox-row"} href={link(message)}>
      {from.agent === "intake" ? (
        // A check in code, not an agent.
        <span className="inbox-check" aria-hidden="true">
          <ListChecks strokeWidth={1.7} />
        </span>
      ) : from.agent ? (
        <AgentIcon agent={from.agent} />
      ) : (
        <Avatar name={from.name} />
      )}
      <span className="inbox-what">
        <span className="inbox-from">
          {fresh && <span className="visually-hidden">New. </span>}
          {from.name}
          <span aria-hidden="true"> · </span>
          <span className="inbox-design">{design.name}</span>
          <time dateTime={at}>{sentAt(at)}</time>
        </span>
        <b>{title}</b>
        {words && <span className="inbox-words">{words}</span>}
      </span>
      <ChevronRight size={16} strokeWidth={1.75} aria-hidden="true" />
    </a>
  );
}

/** "Today", "Yesterday" and "Earlier", in that order, each only when it has something. */
function byDay(messages: readonly Message[]): [string, Message[]][] {
  const start = new Date().setHours(0, 0, 0, 0);
  const groups = new Map<string, Message[]>();
  for (const each of messages) {
    const at = Date.parse(each.at);
    const day = at >= start ? "Today" : at >= start - DAY_MS ? "Yesterday" : "Earlier";
    groups.set(day, [...(groups.get(day) ?? []), each]);
  }
  return [...groups];
}

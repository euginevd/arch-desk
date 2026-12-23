import type { EndingException, Home, TeamAsks } from "../../api";
import { goLiveRow } from "../GoLivePage";
import { designRow, type Work } from "../../components/WorkRows";
import { count } from "../../design-words";
import { href } from "../../route";
import { ago, day } from "../../when";

// Everything on Today that waits on this architect, as rows.

function exceptionRow(each: EndingException): Work {
  const ended = each.state === "ended";
  return {
    key: each.id,
    href: href("decisions", each.id),
    id: each.id,
    title: ended ? "An exception has ended" : "An exception is about to end",
    sub: `${each.title}, ${each.designName}`,
    why: each.fixAsked ? `${each.fixAsked.by} asked for the fix` : "Extend it, or ask for the fix",
    by: `Allowed until ${day(each.endsOn)}`,
    badge: ended
      ? { tone: "bad", says: "Ended" }
      : { tone: "warn", says: each.daysLeft ? count(each.daysLeft, "day") : "Ends today" },
  };
}

/** The words, cut at a space when there are many. */
const start = (words: string, most = 64) =>
  words.length <= most ? words : `${words.slice(0, most).replace(/\s+\S*$/, "")}…`;

/** It opens the conversation, or the design at the comment, where the team's last words are. */
function messageRow(each: TeamAsks): Work {
  return {
    key: `message ${each.id}`,
    href: each.comment
      ? href("designs", each.design.id, "comments", each.comment)
      : href("designs", each.design.id, "messages", each.id),
    id: each.design.id,
    title: each.comment ? `${each.by} commented on the design` : `${each.by} wrote to you`,
    sub: `${each.design.name}, ${each.team}`,
    why: start(each.words),
    by: each.finding ? `About ${each.finding}, ${ago(each.at).toLowerCase()}` : ago(each.at),
    badge: { tone: "info", says: "To answer" },
  };
}

export const waitingRows = ({
  toSign,
  messages,
  exceptions,
  goLive,
}: NonNullable<Home["namedArchitect"]>): Work[] => [
  ...toSign.map((each) => designRow(each, true)),
  ...messages.map(messageRow),
  ...goLive.map(goLiveRow),
  ...exceptions.map(exceptionRow),
];

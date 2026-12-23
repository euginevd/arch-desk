import type { EndingException, Home } from "../../api";
import { goLiveRow } from "../GoLivePage";
import { designRow, type Work } from "../../components/WorkRows";
import { count } from "../../design-words";
import { href } from "../../route";
import { day } from "../../when";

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

export const waitingRows = ({
  toSign,
  exceptions,
  goLive,
}: NonNullable<Home["namedArchitect"]>): Work[] => [
  ...toSign.map((each) => designRow(each, true)),
  ...goLive.map(goLiveRow),
  ...exceptions.map(exceptionRow),
];

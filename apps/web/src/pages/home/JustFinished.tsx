import { Avatar } from "@arch-desk/ui";
import type { Home } from "../../api";
import { ListHead } from "../../components/WorkRows";
import { href } from "../../route";
import { ago, when } from "../../when";

/** What the agents finished lately. Each line opens its design. */
export function JustFinished({ items }: { items: Home["justFinished"] }) {
  return (
    <>
      <ListHead title="Just finished" note="by the agents" />
      {items.length ? (
        <ul className="panel home-feed" aria-label="Just finished">
          {items.map((each) => (
            <li key={`${each.agent} ${each.design.id} ${String(each.version)} ${each.says}`}>
              <a className="feed-row" href={href("designs", each.design.id)}>
                <Avatar name={each.label} shape="square" />
                <span>
                  {each.label} {each.says}
                </span>
                <time className="muted small" dateTime={each.at} title={when(each.at)}>
                  {ago(each.at)}
                </time>
              </a>
            </li>
          ))}
        </ul>
      ) : (
        <p className="home-none">The agents haven't finished anything in the last two weeks.</p>
      )}
    </>
  );
}

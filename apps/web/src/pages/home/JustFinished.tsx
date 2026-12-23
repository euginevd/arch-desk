import type { Home } from "../../api";
import { AgentIcon } from "../../components/AgentIcon";
import { href } from "../../route";
import { ago, when } from "../../when";
import { Folded } from "./Folded";

/** What the agents finished lately. Each line opens its design. */
export function JustFinished({ items, open }: { items: Home["justFinished"]; open: boolean }) {
  return (
    <Folded
      title="Just finished"
      says={items[0] ? `by the agents, ${ago(items[0].at).toLowerCase()}` : "by the agents"}
      open={open}
    >
      {items.length ? (
        <ul className="panel home-feed" aria-label="Just finished">
          {items.map((each) => (
            <li key={`${each.agent} ${each.design.id} ${String(each.version)} ${each.says}`}>
              <a className="feed-row" href={href("designs", each.design.id)}>
                <AgentIcon agent={each.agent} />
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
    </Folded>
  );
}

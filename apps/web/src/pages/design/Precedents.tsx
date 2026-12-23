import { History } from "lucide-react";
import type { DesignBrief } from "../../api";
import { href } from "../../route";
import { day } from "../../when";
import { ResultBadge } from "../decisions/words";

/** Other designs with the same gap, and what was decided. It's there to compare, not to follow. */
export function Precedents({ list }: { list: DesignBrief["precedents"] }) {
  if (!list.length) return null;
  return (
    <section className="precedents" aria-labelledby="precedents">
      <h2 id="precedents">
        <History size={17} strokeWidth={1.75} aria-hidden="true" />
        The same gap before
      </h2>
      <ul>
        {list.map((each) => (
          <li key={each.decisionId}>
            <a href={href("decisions", each.decisionId)}>
              <b>{each.design.name}</b>
              <ResultBadge result={each.result} />
              <small>
                {each.finding}. {each.by}, {day(each.at)}
                {each.acceptedUntil && `, accepted until ${day(each.acceptedUntil)}`}
              </small>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

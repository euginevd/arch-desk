import { Avatar } from "@arch-desk/ui";
import type { DesignDecision, DesignResult } from "../../api";
import { at } from "./words";
import "./recommend.css";

type Recommendations = DesignDecision["recommendations"];

export const RECOMMENDS: Record<DesignResult, string> = {
  approve: "recommends approving it",
  "approve-with-conditions": "recommends approving it with conditions",
  "send-back": "recommends requesting changes",
  reject: "recommends rejecting it",
};

/** What reviewing architects said it should come to, from when that was a role. It stays on record. */
export function Recommendations({ list }: { list: Recommendations }) {
  if (!list.length) return null;
  return (
    <section className="recommended" aria-labelledby="recommended">
      <h2 id="recommended">What reviewers say</h2>
      <ul>
        {list.map(({ by, result, note, at: when }) => (
          <li key={by}>
            <Avatar name={by} />
            <div>
              <p>
                <b>{by}</b> {RECOMMENDS[result]}
              </p>
              <p>{note}</p>
              <small>{at(when)}</small>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

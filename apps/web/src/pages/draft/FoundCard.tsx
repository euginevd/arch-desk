import { Button } from "@arch-desk/ui";
import { ShieldAlert } from "lucide-react";
import type { Draft } from "../../api";

/** What looked like a password or someone's details. It's settled before the AI reads anything. */
export function FoundCard({
  draft: { found },
  busy,
  onSettle,
}: {
  draft: Draft;
  busy: boolean;
  onSettle: (ids: readonly string[], how: "remove" | "fine") => void;
}) {
  return (
    <section className="draft-found" aria-labelledby="draft-found">
      <h2 id="draft-found">
        <ShieldAlert size={18} strokeWidth={1.75} aria-hidden="true" />
        Sort this out before the AI reads it
      </h2>
      <ul>
        {found.map((each) => (
          <li key={each.id}>
            <span>
              <b>{each.says}</b>
              <small>
                <code>{each.shown}</code>,{" "}
                {each.line === null ? "hidden in the file" : `line ${String(each.line)}`}
              </small>
            </span>
            <Button
              small
              disabled={busy}
              onClick={() => {
                onSettle([each.id], "remove");
              }}
            >
              Take it out
            </Button>
            <Button
              small
              variant="secondary"
              disabled={busy}
              onClick={() => {
                onSettle([each.id], "fine");
              }}
            >
              False alarm
            </Button>
          </li>
        ))}
      </ul>
      <p>
        If you take it out, we don't keep the file you uploaded either. A false alarm goes in the
        audit log under your name, without the words.
      </p>
    </section>
  );
}

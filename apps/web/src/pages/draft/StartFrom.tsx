import { Button } from "@arch-desk/ui";
import type { DesignSummary } from "../../api";
import { useLoaded } from "../../use-loaded";
import "./StartFrom.css";

/** The most that are offered at once. */
const MOST = 5;

/** Designs of theirs that have been signed, to start a new one from. Nothing shows when there's none. */
export function StartFrom({
  list,
  busy,
  onPick,
}: {
  list: () => Promise<readonly DesignSummary[]>;
  busy: boolean;
  onPick: (design: string) => void;
}) {
  const { data } = useLoaded(list);
  const signed = (data ?? []).filter((each) => each.decision?.status === "signed").slice(0, MOST);
  if (!signed.length) return null;
  return (
    <section className="start-from" aria-labelledby="start-from">
      <h2 id="start-from">Start from one that's been signed</h2>
      <p>You check every section before it goes anywhere. Its exceptions don't come with it.</p>
      <ul>
        {signed.map((each) => (
          <li key={each.id}>
            <span>
              <b>{each.name}</b> <small>{each.id}</small>
            </span>
            <Button
              small
              variant="secondary"
              disabled={busy}
              aria-label={`Start from this: ${each.name}`}
              onClick={() => {
                onPick(each.id);
              }}
            >
              Start from this
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}

import { Badge } from "@arch-desk/ui";
import type { ConditionRow, Exception } from "../../api";
import { count } from "./words";

interface ObligationsProps {
  /** Null while they load, or when they couldn't be read: no count is shown then. */
  conditions: readonly ConditionRow[] | null;
  exceptions: readonly Exception[] | null;
}

function Owed({ label, n, late, says }: { label: string; n: number; late: number; says: string }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>
        <b>{n}</b>
        {late > 0 && <Badge tone="bad">{says}</Badge>}
      </dd>
    </div>
  );
}

/** What signed decisions still ask of people, for whoever oversees them. The lists are below it. */
export function Obligations({ conditions, exceptions }: ObligationsProps) {
  const owed = conditions?.filter((each) => !each.done);
  const late = owed?.filter((each) => each.state === "late").length ?? 0;
  const ended = exceptions?.filter((each) => each.state === "ended").length ?? 0;
  return (
    <section className="dec-owed" aria-label="What's outstanding">
      <dl>
        {owed && (
          <Owed
            {...{ label: "Outstanding approval conditions", n: owed.length, late }}
            says={`${String(late)} overdue`}
          />
        )}
        {exceptions && (
          <Owed
            label="Expiring exceptions"
            n={exceptions.filter((each) => each.state === "ending").length}
            late={ended}
            says={`${count(ended, "exception")} expired`}
          />
        )}
      </dl>
      <p>
        You can read and export these records. Only a named architect can sign a decision, close a
        condition or extend an exception.
      </p>
    </section>
  );
}

import { AssistantMark, ButtonLink } from "@arch-desk/ui";
import { ArrowRight } from "lucide-react";
import type { Home } from "../../api";
import type { Work } from "../../components/WorkRows";

const WORDS = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine"];
const inWords = (n: number) => WORDS[n] ?? String(n);

/** A sentence or two about what waits, written in code from the person's own work. */
export function briefOf({ namedArchitect, projectTeam, rulesOwner }: Home): string {
  const says = (n: number, one: string, more: string) =>
    n ? [`${inWords(n)} ${n === 1 ? one : more}`] : [];
  const parts = [
    ...says(
      namedArchitect?.toSign.length ?? 0,
      "design is ready for you to sign",
      "designs are ready for you to sign",
    ),
    ...says(
      namedArchitect?.exceptions.length ?? 0,
      "exception needs a decision",
      "exceptions need a decision",
    ),
    ...says(
      projectTeam?.waiting.length ?? 0,
      "of your team's designs needs work",
      "things need work on your team's designs",
    ),
    ...says(
      rulesOwner?.waiting.length ?? 0,
      "version of the rules needs a check",
      "versions of the rules need a check",
    ),
  ];
  return parts.length ? `${parts.join(". ")}.` : "Nothing needs you right now.";
}

/** The card at the top of Home: what needs the person, and the one place to start. */
export function Brief({ home, waiting }: { home: Home; waiting: readonly Work[] }) {
  const first = waiting[0];
  return (
    <section className={first ? "brief" : "brief clear"} aria-label="Today">
      <AssistantMark size={36} />
      <p>
        {briefOf(home)}
        <small>Counted from your own work, not written by a model</small>
      </p>
      {first?.href && (
        <ButtonLink href={first.href}>
          Start with {first.id}
          <ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" />
        </ButtonLink>
      )}
    </section>
  );
}

import { AssistantMark, ButtonLink } from "@arch-desk/ui";
import { ArrowRight } from "lucide-react";
import type { Home } from "../../api";
import type { Work } from "../../components/WorkRows";

type Today = NonNullable<Home["namedArchitect"]>;

const WORDS = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine"];
const inWords = (n: number) => WORDS[n] ?? String(n);

/** A sentence or two about what waits, written in code from the person's own work. */
export function briefOf({
  toSign,
  messages,
  exceptions,
}: Pick<Today, "toSign" | "messages" | "exceptions">): string {
  const says = (n: number, one: string, more: string) =>
    n ? [`${inWords(n)} ${n === 1 ? one : more}`] : [];
  const parts = [
    ...says(toSign.length, "design is ready for you to sign", "designs are ready for you to sign"),
    ...says(
      messages.length,
      "team is waiting for your answer",
      "teams are waiting for your answer",
    ),
    ...says(exceptions.length, "exception needs a decision", "exceptions need a decision"),
  ];
  return parts.length ? `${parts.join(". ")}.` : "Nothing needs you right now.";
}

/** The card at the top: what needs the person, and the one place to start. */
export function Brief({ today, first }: { today: Today; first: Work | undefined }) {
  return (
    <section className={first ? "brief" : "brief clear"} aria-label="Today">
      <AssistantMark size={36} />
      <p>
        {briefOf(today)}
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

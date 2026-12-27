import { ButtonLink } from "@arch-desk/ui";
import { ArrowRight } from "lucide-react";
import type { Api, Home } from "../api";
import { count } from "../design-words";
import { Due, findingsOf } from "../review-words";
import { href } from "../route";
import { useLoaded } from "../use-loaded";
import "./NextForYou.css";

interface NextForYouProps {
  home: Api["home"]["get"];
  /** The design they've just finished with. */
  after: string;
}

/** What waits on them, in the order Home has it: designs to decide, stopped reviews, then go-lives. */
function waiting(work: Home["namedArchitect"], after: string) {
  if (!work) return [];
  return [
    ...work.toSign.map((design) => ({
      design,
      to: href("designs", design.id),
      says: findingsOf(design),
      go: "Review and decide",
    })),
    ...work.stopped.map((design) => ({
      design,
      to: href("designs", design.id),
      says: "Its AI review was interrupted",
      go: "Open the review",
    })),
    ...work.goLive.map(({ design, stage }) => ({
      design,
      to: href("go-live", design.id),
      says: stage.says,
      go: "Open its AI testing",
    })),
  ].filter(({ design }) => design.id !== after);
}

/** Once a reviewer has finished with one, the next that needs them, so nobody has to go and look. */
export function NextForYou({ home, after }: NextForYouProps) {
  const { data } = useLoaded(home);
  if (!data) return null;
  const [next, ...rest] = waiting(data.namedArchitect, after);
  return (
    <section className="next-for-you" aria-labelledby="next-for-you">
      <h2 id="next-for-you">{next ? "Next for you" : "Nothing else needs you"}</h2>
      {next ? (
        <>
          <p>
            <b>{next.design.name}</b>
            <small>{next.says}</small>
          </p>
          {"dueOn" in next.design && <Due design={next.design} />}
          <ButtonLink href={next.to}>
            {next.go}
            <ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" />
          </ButtonLink>
          {rest.length > 0 && <a href={href("home")}>{count(rest.length, "more item")} on Home</a>}
        </>
      ) : (
        <a href={href("home")}>Back to Home</a>
      )}
    </section>
  );
}

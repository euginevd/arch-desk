import { ArrowRight } from "lucide-react";
import type { PageProps } from "../menu";
import { count } from "../design-words";
import "../pages/ideas/ideas.css";
import { seesIdeas } from "../pages/ideas/words";
import { href } from "../route";
import { useLoaded } from "../use-loaded";

/** Ideas waiting for an architect's answer, at the top of what else waits on them. */
export function IdeasWaiting({ api, me }: Pick<PageProps, "api" | "me">) {
  return seesIdeas(me) && me.can.includes("ideas.decide") ? <Row api={api} /> : null;
}

function Row({ api }: Pick<PageProps, "api">) {
  const { data } = useLoaded(api.ideas.list);
  const waiting = data?.filter((each) => each.status === "sent" && !each.own) ?? [];
  const [first] = waiting;
  if (!first) return null;
  return (
    <a
      className="ideas-waiting"
      href={waiting.length === 1 ? href("ideas", first.id) : href("ideas")}
    >
      <span>
        <b>{count(waiting.length, "idea")} waiting for your answer</b>
      </span>
      <ArrowRight size={15} strokeWidth={1.75} aria-hidden="true" />
    </a>
  );
}

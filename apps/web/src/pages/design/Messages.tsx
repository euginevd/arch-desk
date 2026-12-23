import { Avatar, EmptyState, ErrorNotice, Loading, LinkButton } from "@arch-desk/ui";
import { type ReactNode, useCallback } from "react";
import type { DesignFinding, ReviewApi, ReviewedDesign } from "../../api";
import { AgentIcon } from "../../components/AgentIcon";
import { useLoaded } from "../../use-loaded";
import { Markdown } from "./Markdown";
import { ASKED } from "./Questions";
import { agentLabel, at } from "./words";

interface Said {
  key: string;
  at: string;
  who: string;
  /** Set when an agent said it. */
  agent?: string;
  does: string;
  words: ReactNode;
  finding?: DesignFinding;
}

/** What people wrote on this version, which the page has already. */
function written({ review, decision }: ReviewedDesign): Said[] {
  const said: Said[] = [];
  for (const finding of review?.findings ?? []) {
    const { claim } = finding;
    if (claim) {
      said.push({
        key: `claim ${finding.id}`,
        at: claim.at,
        who: claim.by,
        does: `marked it fixed on version ${String(claim.version)}`,
        words: <p>{claim.note}</p>,
        finding,
      });
    }
  }
  const decided = decision?.decided;
  if (decided) {
    said.push({
      key: "decided",
      at: decided.at,
      who: decided.by,
      does: decision.status === "sent-back" ? "sent it back" : "signed it",
      words: <p>{decided.reasons}</p>,
    });
  }
  return said;
}

interface MessagesProps {
  api: ReviewApi;
  page: ReviewedDesign;
  /** Whether this person can read what was asked. */
  canRead: boolean;
  onOpen: (finding: DesignFinding) => void;
}

/** Everything said about this version, by people and by the agents they asked. */
export function Messages({ api, page, canRead, onOpen }: MessagesProps) {
  const reviewId = page.review?.id;
  const ids = (canRead ? (page.review?.findings ?? []) : [])
    .filter((each) => each.questions > 0)
    .map((each) => each.id)
    .join(" ");
  const load = useCallback(async () => {
    const wanted = reviewId && ids ? ids.split(" ") : [];
    const got = await Promise.all(wanted.map((id) => api.questions(reviewId ?? "", id)));
    return got.map((each, i) => ({ id: wanted[i], questions: each.questions }));
  }, [api, reviewId, ids]);
  const { data, error } = useLoaded(load);

  const asked = (data ?? []).flatMap(({ id, questions }): Said[] => {
    const finding = page.review?.findings.find((each) => each.id === id);
    if (!finding) return [];
    return questions.flatMap((each): Said[] => [
      {
        key: each.id,
        at: each.askedAt,
        who: each.askedBy,
        does: `asked the ${agentLabel(each.agent).toLowerCase()}`,
        words: <p>{each.question ?? ASKED[each.about]}</p>,
        finding,
      },
      {
        key: `${each.id} answer`,
        at: each.askedAt,
        who: agentLabel(each.agent),
        agent: each.agent,
        does: each.status === "waiting" ? "is reading the design again" : "answered",
        words: each.answer ? (
          <Markdown text={each.answer} />
        ) : each.status === "failed" ? (
          <p>{each.problem ?? "It couldn't answer."}</p>
        ) : null,
        finding,
      },
    ]);
  });
  const all = [...asked, ...written(page)].sort((a, b) => a.at.localeCompare(b.at));
  return (
    <>
      {error && <ErrorNotice>{error}</ErrorNotice>}
      {!data && !error && <Loading>Loading the messages…</Loading>}
      {data && !all.length && (
        <EmptyState title="No messages yet.">
          Questions to the agents, fixes and the architect&apos;s reasons show here.
        </EmptyState>
      )}
      <ol className="said" aria-label="Messages">
        {all.map((each) => (
          <li key={each.key}>
            {each.agent ? <AgentIcon agent={each.agent} /> : <Avatar name={each.who} />}
            <div>
              <p className="said-by">
                <b>{each.who}</b> {each.does}
                {!each.agent && <time dateTime={each.at}>{at(each.at)}</time>}
              </p>
              {each.finding && <About finding={each.finding} onOpen={onOpen} />}
              {each.words && <div className="said-words">{each.words}</div>}
            </div>
          </li>
        ))}
      </ol>
      {page.review && page.review.findings.length > 0 && (
        <p className="fcards-foot">Open a finding to ask its agent about it.</p>
      )}
    </>
  );
}

function About({
  finding,
  onOpen,
}: {
  finding: DesignFinding;
  onOpen: (finding: DesignFinding) => void;
}) {
  return (
    <LinkButton
      className="small"
      onClick={() => {
        onOpen(finding);
      }}
    >
      {finding.title}
    </LinkButton>
  );
}

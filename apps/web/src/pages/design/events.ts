import type { ReviewedDesign } from "../../api";
import { count } from "../../design-words";
import { day, when } from "../../when";

/** What has to happen next, on the latest version, and who does it. */
function nextOf({ status, shown, version, team, dueOn }: ReviewedDesign) {
  if (shown !== version) return null;
  const reviewer = team.architect ?? "A reviewer";
  switch (status.key) {
    case "incomplete":
      return { title: `Next: ${team.name} sends what's missing` };
    case "findings":
      // Nobody has to wait for the answers: a reviewer can decide now.
      return {
        title: `Next: ${team.name} answers the findings, or ${team.architect ?? "a reviewer"} decides`,
      };
    case "changes":
      return { title: `Next: ${team.name} sends a new version` };
    case "decision":
      return {
        title: `Next: ${reviewer} decides`,
        detail: dueOn ? `By ${day(dueOn)}` : undefined,
      };
    default:
      return null;
  }
}

/** What happened to this version, oldest first. */
export function eventsOf(page: ReviewedDesign) {
  const { review, decision, missing } = page;
  const decided = decision?.decided;
  const accepted = (review?.findings ?? []).filter((each) => each.exception);
  const done = review && !["queued", "running", "stopped"].includes(review.status);
  const did = { "sent-back": "Changes requested", rejected: "Rejected" } as Partial<
    Record<string, string>
  >;
  const found = review?.findings ?? [];
  const open = found.filter((each) => each.status === "open").length;
  const finished = (review?.agents ?? [])
    .flatMap((each) => each.finishedAt ?? [])
    .sort()
    .at(-1);
  const next = nextOf(page);
  return [
    {
      title: `Version ${String(page.shown)} submitted by ${page.submittedBy.name}`,
      detail: when(page.submittedAt),
    },
    ...(missing.length ? [{ title: "Something was missing", detail: page.add.join(" ") }] : []),
    ...(review
      ? [
          {
            title: done
              ? "The AI reviewers checked it"
              : review.status === "stopped"
                ? "The review stopped"
                : review.status === "running"
                  ? "The AI reviewers are checking it now"
                  : "In line for the AI reviewers",
            detail: [
              done && finished ? when(finished) : "",
              review.rules.version === null
                ? `Against ${review.rules.source}`
                : `Against version ${String(review.rules.version)} of the standards`,
            ]
              .filter(Boolean)
              .join(" · "),
          },
        ]
      : []),
    ...(done
      ? [
          {
            title: found.length
              ? `They raised ${count(found.length, "finding")}`
              : "They raised no findings",
            detail: found.length
              ? open
                ? `${String(open)} still open`
                : "All settled"
              : undefined,
          },
          {
            title: "The chief reviewer drafted a decision",
            detail: decided ? undefined : "It isn't final until a person signs",
          },
        ]
      : []),
    ...accepted.map(({ title, exception }) => ({
      title: `${exception?.acceptedBy.name ?? "Someone"} accepted "${title}"`,
      detail: exception ? `Until ${day(exception.endsOn)}` : undefined,
    })),
    ...(decided
      ? [
          {
            title: `${did[decision.status] ?? "Signed"} by ${decided.by}`,
            detail: when(decided.at),
          },
        ]
      : []),
    ...(next ? [{ ...next, next: true }] : []),
  ];
}

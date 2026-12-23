import type { ReviewedDesign } from "../../api";
import { day, when } from "../../when";

/** What happened to this version, oldest first. */
export function eventsOf(page: ReviewedDesign) {
  const { review, decision, missing } = page;
  const decided = decision?.decided;
  const accepted = (review?.findings ?? []).filter((each) => each.exception);
  const done = review && !["queued", "running", "stopped"].includes(review.status);
  const did = { "sent-back": "Changes requested", rejected: "Rejected" } as Partial<
    Record<string, string>
  >;
  return [
    {
      title: `Version ${String(page.shown)} submitted by ${page.submittedBy.name}`,
      detail: when(page.submittedAt),
    },
    missing.length
      ? { title: "Intake asked for more", detail: page.add.join(" ") }
      : { title: "Intake found everything it needs" },
    ...(review
      ? [
          {
            title: done
              ? "The AI reviewers reviewed it"
              : review.status === "stopped"
                ? "The review stopped"
                : review.status === "running"
                  ? "The AI reviewers are reviewing it"
                  : "In line for the AI reviewers",
            detail: `Against ${review.rules.source}${review.rules.version === null ? "" : `, version ${String(review.rules.version)}`}`,
          },
        ]
      : []),
    ...(done
      ? [
          {
            title: review.findings.length
              ? `${String(review.findings.length)} ${review.findings.length === 1 ? "finding" : "findings"} raised`
              : "No findings",
          },
        ]
      : []),
    ...(done ? [{ title: "The chief reviewer drafted the decision" }] : []),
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
  ];
}

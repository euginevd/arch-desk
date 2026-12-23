import type { Db } from "./db.ts";
import type { Message } from "./messages.ts";
import { reviews, type SignOff } from "./reviews.ts";
import type { Worker } from "./roles.ts";

// What go-live has to say to a project team: a fix an architect approved, for them to make, and
// each decision once it's signed. Read from the reviews of their own designs and nothing else.

const SAYS: Record<SignOff["result"], string> = {
  go: "Signed it to go live",
  "go-with-conditions": "Signed it to go live, with conditions",
  "no-go": "Decided it can't go live yet",
};

export async function goLiveMessages(
  db: Db,
  { orgId, teams, features }: Pick<Worker, "orgId" | "teams" | "features">,
  most: number,
): Promise<Message[]> {
  if (!features.includes("assurance-team") || !teams.length) return [];
  const { rows } = await db.query<{ id: string; design_id: string; name: string; latest: number }>(
    `SELECT r.id, r.design_id, d.name,
            (SELECT max(v.version) FROM design_versions v WHERE v.design_id = d.id) AS latest
       FROM reviews r JOIN designs d ON d.id = r.design_id
      WHERE r.org_id = $1 AND d.team_id = ANY($2::text[])
      ORDER BY r.updated_at DESC LIMIT $3`,
    [orgId, teams.map((team) => team.id), most],
  );
  const data = reviews(db);
  const sent = await Promise.all(
    rows.map(async (row): Promise<Message[]> => {
      const review = await data.review(row.id);
      if (!review) return [];
      const [findings, proposals] = await Promise.all([
        data.findings(row.id),
        data.proposals(row.id),
      ]);
      const about = {
        design: { id: row.design_id, name: row.name },
        version: review.design?.version === row.latest ? null : (review.design?.version ?? null),
        finding: null,
      };
      const person = (name: string) => ({ name, agent: null });
      return [
        ...proposals.flatMap((each): Message[] => {
          const finding = findings.find((one) => one.id === each.finding);
          if (each.kind !== "fix" || each.status !== "approved" || !finding) return [];
          return [
            {
              ...about,
              id: `go-live-fix ${row.id} ${each.id}`,
              kind: "go-live-fix",
              from: person(each.decidedBy?.name ?? "A named architect"),
              title: `Asked you to fix: ${finding.title}`,
              words: each.explanation,
              at: each.decidedAt ?? review.updatedAt,
            },
          ];
        }),
        ...(review.signoff
          ? [
              {
                ...about,
                id: `go-live ${row.id}`,
                kind: "go-live-signed" as const,
                from: person(review.signoff.signedBy.name),
                title: review.signoff.designWrong
                  ? "Sent the design back: it can't go live as designed"
                  : SAYS[review.signoff.result],
                words: review.signoff.designWrong ?? review.signoff.reasons,
                at: review.signoff.signedAt,
              },
            ]
          : []),
      ];
    }),
  );
  return sent.flat();
}

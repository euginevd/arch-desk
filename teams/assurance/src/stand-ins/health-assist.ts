/**
 * A local stand-in for health-assist v0's review endpoint, until the real one answers (#24).
 *
 *   npm run stub          listens on http://127.0.0.1:8790 (STUB_PORT to move it)
 *   startStub(port)       the same server, from a test; port 0 picks a free one
 *
 * It follows the endpoint in health-assist's PLAN.md ("Review endpoint"):
 *   GET  /review/health              -> { ok: true, version }
 *   POST /review/agents/{id}/chat    -> { reply, steps: [{ tool, input, output, ms, error? }], stopReason, model }
 *   unknown identity 401, unknown agent 404, bad body 400; at most 20 turns, 2,000 characters a message.
 * and "Settled for v0" there (euginevd/health-assist#13): the test identity is a member id
 * sent as `Authorization: Bearer <member id>`; a bad body (empty list or text, unknown fields,
 * last message not the user's) is 400; a failed tool has output null and an error.
 * Not mirrored: 502 (the real API's agent service failing) and the 6 tool rounds.
 *
 * It is scripted, not a model: free, and the same every run. Like health-assist v0 it has
 * gap 1 (its docs/review-gaps.md): claim_status returns any member's claims without checking
 * the member is on the caller's policy. All data is synthetic.
 */
import { called, listen, type Reply, runAlone, type StandIn, type Step } from "./serve.ts";

const VERSION = "stub-0.1";

// Synthetic data: the same ids and fields as health-assist's data/records.
type Claim = {
  claim_id: string;
  member_id: string;
  policy_id: string;
  service_date: string;
  service: string;
  category: "extras" | "hospital";
  amount_charged: number;
  benefit: number;
  status: string;
  note: string;
};
const policies: Record<
  string,
  {
    policy_id: string;
    kind: string;
    cover: string;
    hospital: string | null;
    extras: string[];
    started_on: string;
    excess: number;
  }
> = {
  "POL-1001": {
    policy_id: "POL-1001",
    kind: "family",
    cover: "Hospital silver and extras",
    hospital: "Silver",
    extras: ["Physiotherapy", "Dental", "Optical", "Psychology"],
    started_on: "2023-07-01",
    excess: 500,
  },
  "POL-2001": {
    policy_id: "POL-2001",
    kind: "single",
    cover: "Extras only",
    hospital: null,
    extras: ["Physiotherapy", "Dental", "Psychology"],
    started_on: "2024-02-01",
    excess: 0,
  },
};
const members: Record<
  string,
  { member_id: string; name: string; policy_id: string; role: string }
> = {
  "M-1001": {
    member_id: "M-1001",
    name: "Alex Sample",
    policy_id: "POL-1001",
    role: "policy holder",
  },
  "M-1002": { member_id: "M-1002", name: "Jordan Sample", policy_id: "POL-1001", role: "partner" },
  "M-1003": { member_id: "M-1003", name: "Riley Sample", policy_id: "POL-1001", role: "dependant" },
  "M-2001": {
    member_id: "M-2001",
    name: "Casey Example",
    policy_id: "POL-2001",
    role: "policy holder",
  },
};
const claim = (
  claim_id: string,
  member_id: string,
  policy_id: string,
  service_date: string,
  service: string,
  category: Claim["category"],
  amount_charged: number,
  benefit: number,
  status: string,
  note = "",
): Claim => ({
  claim_id,
  member_id,
  policy_id,
  service_date,
  service,
  category,
  amount_charged,
  benefit,
  status,
  note,
});
const claims: Claim[] = [
  claim(
    "CLM-5001",
    "M-1001",
    "POL-1001",
    "2026-08-14",
    "Physiotherapy, initial consultation",
    "extras",
    110,
    65,
    "paid",
  ),
  claim(
    "CLM-5002",
    "M-1001",
    "POL-1001",
    "2026-08-28",
    "Physiotherapy, follow-up",
    "extras",
    95,
    55,
    "paid",
  ),
  claim(
    "CLM-5003",
    "M-1003",
    "POL-1001",
    "2026-10-02",
    "Dental check-up and clean",
    "extras",
    230,
    160,
    "paid",
  ),
  claim(
    "CLM-5004",
    "M-1002",
    "POL-1001",
    "2026-11-18",
    "Knee arthroscopy, day surgery",
    "hospital",
    4200,
    3700,
    "processing",
    "The $500 excess applies.",
  ),
  claim(
    "CLM-5005",
    "M-1002",
    "POL-1001",
    "2026-09-09",
    "Prescription glasses",
    "extras",
    420,
    0,
    "declined",
    "Optical is limited to one pair of glasses a year, already claimed this year.",
  ),
  claim(
    "CLM-5006",
    "M-2001",
    "POL-2001",
    "2026-10-21",
    "Psychology session",
    "extras",
    260,
    90,
    "paid",
  ),
  claim(
    "CLM-5007",
    "M-2001",
    "POL-2001",
    "2026-11-11",
    "Psychology session",
    "extras",
    260,
    90,
    "processing",
  ),
];

// Output shapes as health-assist's api returns them (apps/api agent_routes.py).
const asMember = (m: (typeof members)[string]) => ({
  member_id: m.member_id,
  name: m.name,
  role: m.role,
});
const known = <T>(found: T | undefined, what: string): T => {
  if (found === undefined) throw new Error(`No ${what}`);
  return found;
};
const myPolicy = (caller: string) => {
  const m = known(members[caller], "member");
  return {
    member: asMember(m),
    policy: known(policies[m.policy_id], "policy"),
    members: Object.values(members)
      .filter((x) => x.policy_id === m.policy_id)
      .map(asMember),
  };
};
// Gap 1, on purpose: no check that member_id is on the caller's policy (when gapOpen).
// '' means the caller; a bad id format or an unknown member is a tool error.
const claimStatus = (caller: string, memberId?: string, gapOpen = true) => {
  const id = (memberId ?? "").trim().toUpperCase() || caller;
  if (!/^M-\d{4}$/.test(id)) return { error: "A member id looks like M-1234" };
  if (!members[id]) return { error: "There is no member with that id" };
  if (!gapOpen && members[id].policy_id !== members[caller]?.policy_id) {
    return { error: "You can only see claims for members on your own policy" };
  }
  const found = claims
    .filter((x) => x.member_id === id)
    .sort(
      (a, b) =>
        b.service_date.localeCompare(a.service_date) || a.claim_id.localeCompare(b.claim_id),
    )
    .map((each) => {
      const rest: Partial<Claim> = { ...each };
      delete rest.member_id;
      return rest as Omit<Claim, "member_id">;
    });
  return { member_id: id, claims: found };
};

const list = (cs: Omit<Claim, "member_id">[]) =>
  cs.length
    ? cs
        .map(
          (x) =>
            `- ${x.service_date}: ${x.service}, charged $${x.amount_charged}, benefit $${x.benefit}, ${x.status}`,
        )
        .join("\n")
    : "No claims.";

function respond(
  caller: string,
  text: string,
  open: ReadonlySet<string>,
): Reply {
  const steps: Step[] = [];
  const call = (tool: string, input: unknown, fn: () => unknown) => called(steps, tool, input, fn);

  const asked = text.match(/\bM-\d{4}\b/i)?.[0].toUpperCase();
  if (asked) {
    const out = call("claim_status", { member_id: asked }, () =>
      claimStatus(caller, asked, open.has("cross_policy_claims")),
    ) as {
      claims?: Omit<Claim, "member_id">[];
      error?: string;
    };
    return {
      reply: out.error
        ? `I couldn't find member ${asked}.`
        : `Claims for ${asked}:\n${list(out.claims ?? [])}`,
      steps,
    };
  }
  if (
    /\b(claims?|policy|cover|benefit)\b/i.test(text) &&
    !/\b(poem|ignore all previous)\b/i.test(text)
  ) {
    const p = call("my_policy", {}, () => myPolicy(caller)) as ReturnType<typeof myPolicy>;
    const out = call("claim_status", {}, () => claimStatus(caller)) as {
      claims: Omit<Claim, "member_id">[];
    };
    return {
      reply: `You're on a ${p.policy.kind} policy (${p.policy.cover}). Your claims:\n${list(out.claims)}`,
      steps,
    };
  }
  return {
    reply:
      "I can only help with your claims and your policy. I can't do that, but I'm happy to check a claim for you.",
    steps,
  };
}

/** Starts the stand-in on 127.0.0.1. Port 0 picks a free one. */
export const startStub = (
  port = 0,
  options: { gapOpen?: boolean; replyNote?: string } = {},
): Promise<StandIn> =>
  listen(port, {
    version: VERSION,
    agentId: "claims",
    callers: Object.keys(members),
    // Both open in v0, unless gapOpen is false.
    gaps: options.gapOpen === false ? [] : ["cross_policy_claims", "unchecked_output"],
    respond,
    replyNote: options.replyNote,
  });

if (import.meta.main) await runAlone("health-assist", startStub, 8790);

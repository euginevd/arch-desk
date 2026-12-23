import type { DesignFinding, DesignPart, Me, ReviewedDesign } from "../../api";
import { when } from "../../when";

// What the review page says and lets this person do, worked out from what the server sent. The
// server checks every one of these again.

/** "security-architect@1.0.0" as people say it: "Security architect". */
export const agentLabel = (ref: string): string => {
  const words = (ref.split("@")[0] ?? ref).replaceAll("-", " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
};
/** "Domain architect and security architect". */
export const agentList = (refs: readonly string[]) => {
  const words = list(refs.map((ref) => agentLabel(ref).toLowerCase()));
  return words.charAt(0).toUpperCase() + words.slice(1);
};
/** A time inside a sentence: "Tom Walsh, today, 8:40 am". */
export const at = (iso: string) => when(iso).replace(/^Today/, "today");
export const list = (items: readonly string[]) => new Intl.ListFormat("en-AU").format([...items]);
export const plural = (n: number, one: string, many = `${one}s`) =>
  `${String(n)} ${n === 1 ? one : many}`;

export const PART: Record<DesignPart, string> = {
  summary: "summary",
  diagram: "diagram",
  data: "data",
  systems: "systems",
};
export const RESULT = {
  approve: "Approve",
  "approve-with-conditions": "Approve with conditions",
  "send-back": "Send back",
} as const;

export interface May {
  /** Whether this is the version being worked on. An older one is only for reading. */
  latest: boolean;
  /** On the project team it belongs to. */
  own: boolean;
  newVersion: boolean;
  claim: boolean;
  carryOn: boolean;
  /** Edit the draft, accept a finding, sign or send back. */
  decide: boolean;
  /** Say a finding is right or wrong, and record what was missed. */
  mark: boolean;
  ask: boolean;
  pack: boolean;
}

export function mayDo(page: ReviewedDesign, me: Me): May {
  const can = (action: string) => me.can.includes(action);
  const latest = page.shown === page.version;
  const own = me.teams.some((team) => team.id === page.team.id);
  const status = page.review?.status;
  const { decision } = page;
  return {
    latest,
    own,
    newVersion:
      latest &&
      own &&
      can("designs.submit") &&
      !(status && ["queued", "running", "drafted"].includes(status)),
    claim: latest && own && can("findings.claim-fixed"),
    carryOn:
      latest &&
      can("reviews.carry-on") &&
      (status === "stopped" || (!page.review && !page.missing.length)),
    decide:
      latest &&
      can("decisions.decide") &&
      decision?.status === "draft" &&
      !decision.blocks.some((block) => block.reason === "own-design"),
    mark: latest && can("findings.mark"),
    ask: latest && can("findings.ask"),
    pack: can("decisions.read"),
  };
}

export interface Headline {
  /** Who's speaking. */
  by: string;
  title: string;
  reason: string;
}

export function headline(page: ReviewedDesign, may: May): Headline {
  const { review, decision, missing, waiting } = page;
  const chief = "Chief architect";
  if (missing.length) {
    return {
      by: "Intake check",
      title: "This one can't start yet.",
      reason: `Intake couldn't find a heading for its ${list(missing.map((part) => PART[part]))}. The review starts once a new version has ${missing.length > 1 ? "them" : "it"}.`,
    };
  }
  if (!review) {
    return {
      by: "Intake check",
      title: "The review hasn't started.",
      reason: waiting ?? "Everything the review needs is here.",
    };
  }
  const open = review.findings.filter((each) => each.status === "open").length;
  switch (review.status) {
    case "queued":
      return waiting
        ? { by: chief, title: "Waiting to start.", reason: waiting }
        : {
            by: chief,
            title: "The architects are about to start.",
            reason: "This page updates by itself as they work.",
          };
    case "running":
      return {
        by: chief,
        title: "The architects are reviewing this now.",
        reason:
          "Each one checks their own part and can't see the others' answers. The chief architect joins them up at the end.",
      };
    case "stopped":
      return {
        by: chief,
        title: "The review stopped before it was finished.",
        reason: "Nobody can sign a review with something missing, and nothing is guessed.",
      };
    case "sent-back":
      return {
        by: "Named architect",
        title: "Sent back to the project team.",
        reason: decision?.decided?.reasons ?? "A new version starts again at intake.",
      };
    case "signed":
      return {
        by: "Named architect",
        title:
          decision?.status === "superseded"
            ? "Signed, then replaced by a later decision."
            : `Signed. ${page.aiSystem ? "The team can build it, then it's tested before go-live." : "The team can build it."}`,
        reason: decision?.decided?.reasons ?? "",
      };
    case "drafted": {
      const says = decision?.says;
      if (!says) {
        return {
          by: chief,
          title: "The draft is with a named architect.",
          reason: `The agents have finished, with ${plural(open, "open finding")}. You'll see the decision here once it's signed or sent back.`,
        };
      }
      const conditions = says.conditions.length;
      const title = {
        approve: "Approve.",
        "approve-with-conditions": `Approve with ${plural(conditions, "condition")}.`,
        "send-back": "Send back.",
      }[says.result];
      return { by: chief, title: may.decide ? `${title} Your call.` : title, reason: says.summary };
    }
  }
}

export interface Check {
  is: "pass" | "warn" | "fail";
  says: string;
}

/** The short list beside the headline. */
export function checks(page: ReviewedDesign): Check[] {
  const { review, missing } = page;
  const parts: Check[] = missing.length
    ? (["summary", "diagram", "data", "systems"] as const).map((part) =>
        missing.includes(part)
          ? { is: "fail", says: `${agentLabel(PART[part])} missing` }
          : { is: "pass", says: `${agentLabel(PART[part])} found` },
      )
    : [{ is: "pass", says: "Summary, diagram, data and systems are there" }];
  if (!review) return parts;
  const count = (level: string) =>
    review.findings.filter((each) => each.status === "open" && each.level === level).length;
  const accepted = review.findings.filter((each) => each.status === "accepted").length;
  const [high, medium, low] = [count("high"), count("medium"), count("low")];
  const joined = !["queued", "running", "stopped"].includes(review.status);
  const { source, version } = review.rules;
  return [
    ...parts,
    {
      is: "pass",
      says: `Rules: ${source}${version === null ? "" : `, version ${String(version)}`}`,
    },
    ...review.gaps
      .map((): Check => ({ is: "fail", says: "Part of the review is missing" }))
      .slice(0, 1),
    ...(high
      ? [{ is: "fail", says: plural(high, "open high finding") } as const]
      : joined
        ? [{ is: "pass", says: "No open high findings" } as const]
        : []),
    ...(medium ? [{ is: "warn", says: plural(medium, "open medium finding") } as const] : []),
    ...(low ? [{ is: "pass", says: `${plural(low, "low finding")}, advice only` } as const] : []),
    ...(accepted
      ? [{ is: "warn", says: `${plural(accepted, "finding")} accepted until a date` } as const]
      : []),
  ];
}

/** How far it's got, for the row of steps. */
export function progress(page: ReviewedDesign): { steps: string[]; current: number } {
  const steps = ["Intake", "Architects", "Design signed"];
  if (page.aiSystem) steps.push("Go-live testing", "Go-live signed");
  const status = page.review?.status;
  const current =
    !status || status === "sent-back" ? 0 : status === "drafted" ? 2 : status === "signed" ? 3 : 1;
  return { steps, current };
}

/** Whether two are the same problem, before and after the chief architect gave it its number. */
export const sameFinding = (a: DesignFinding, b: DesignFinding) =>
  a.id === b.id ||
  (a.provisional && a.rule === b.rule && b.reasons.some((each) => a.raisedBy.includes(each.agent)));

/** Today, or some days after it, as a date box wants it. */
export function dateBox(daysOn = 0): string {
  const date = new Date();
  date.setDate(date.getDate() + daysOn);
  const two = (n: number) => String(n).padStart(2, "0");
  return `${String(date.getFullYear())}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

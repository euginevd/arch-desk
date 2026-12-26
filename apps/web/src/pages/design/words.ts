import type { DesignFinding, DesignPart, Me, ReviewedDesign } from "../../api";
import { inWords } from "../../review-words";
import { day, when } from "../../when";

// What the review page says and lets this person do, worked out from what the server sent. The
// server checks every one of these again.

/** The two in AI testing. Signed records keep their first names. */
const CALLED: Partial<Record<string, string>> = {
  "lead-analyst": "drafter",
  "test-analyst": "tester",
};

/** "security-architect@1.0.0" as people say it: "security reviewer". "Architect" is for people. */
export const agentWords = (ref: string): string => {
  const name = ref.split("@")[0] ?? ref;
  return CALLED[name] ?? name.replace(/-architect$/, "-reviewer").replaceAll("-", " ");
};
export const agentLabel = (ref: string): string => {
  const words = agentWords(ref);
  return words.charAt(0).toUpperCase() + words.slice(1);
};
/** "Domain reviewer and security reviewer". */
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
  "send-back": "Request changes",
  reject: "Reject",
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
  /** Add a finding the agents didn't raise, while nobody has decided. */
  add: boolean;
  /** Say what it should come to, for whoever decides. Not for someone who can decide. */
  ask: boolean;
  /** Write to whoever is on the other side of the design. Signed or not. */
  write: boolean;
  pack: boolean;
}

export function mayDo(page: ReviewedDesign, me: Me): May {
  const can = (action: string) => me.can.includes(action);
  const latest = page.shown === page.version;
  const own = me.teams.some((team) => team.id === page.team.id);
  const status = page.review?.status;
  const { decision } = page;
  // Nobody weighs in on a design they submitted.
  const open =
    latest &&
    decision?.status === "draft" &&
    !decision.blocks.some((block) => block.reason === "own-design");
  return {
    latest,
    own,
    newVersion:
      latest &&
      own &&
      can("designs.submit") &&
      !(status && ["queued", "running"].includes(status)) &&
      // A rejected design is finished, unless an earlier version of it is still approved.
      (status !== "rejected" || page.versions.some((each) => each.decision?.status === "signed")),
    claim: latest && own && can("findings.claim-fixed"),
    carryOn:
      latest &&
      can("reviews.carry-on") &&
      (status === "stopped" || (!page.review && !page.missing.length)),
    decide: open && can("decisions.decide"),
    add: open && can("findings.add"),
    mark: latest && can("findings.mark"),
    ask: latest && can("findings.ask"),
    write: latest && can("conversation.write"),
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
  const chief = "Chief reviewer";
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
            title: "The AI reviewers are about to start.",
            reason: "This page updates by itself as they work.",
          };
    case "running":
      return {
        by: chief,
        title: "The AI reviewers are reviewing this now.",
        reason:
          "Each one checks their own part and can't see the others' answers. The chief reviewer joins them up at the end.",
      };
    case "stopped":
      return {
        by: chief,
        title: "The review stopped before it was finished.",
        reason: "Nobody can sign a review with something missing, and nothing is guessed.",
      };
    case "sent-back":
      return {
        by: "Reviewer",
        title: may.newVersion
          ? "Your turn."
          : may.own
            ? "Changes requested."
            : "Sent back to the solution architect for changes.",
        reason: decision?.decided?.reasons ?? "A new version starts again at intake.",
      };
    case "rejected":
      return {
        by: "Reviewer",
        title: "Rejected. It isn't going ahead.",
        reason: decision?.decided?.reasons ?? "",
      };
    case "signed":
      return {
        by: "Reviewer",
        title:
          decision?.status === "superseded"
            ? "Approved, then superseded by a later decision."
            : `Approved${decision?.says?.conditions.length ? `, with ${inWords(decision.says.conditions.length, "condition")}` : ""}. The team can build it.`,
        reason: decision?.decided?.reasons ?? "",
      };
    case "drafted": {
      const says = decision?.says;
      if (!says && may.own && page.status.key === "findings") {
        return {
          by: chief,
          title: "Your turn.",
          reason: `The agents have finished, with ${plural(open, "open finding")}. Address ${open === 1 ? "it" : "them"}, and ${page.team.architect ?? "a human reviewer"} decides next.`,
        };
      }
      if (!says) {
        return {
          by: chief,
          title: `${page.team.architect ?? "A human reviewer"} decides next.`,
          reason: `The AI reviewers have finished, with ${open ? plural(open, "open finding") : "no open findings"}.${page.dueOn ? ` The decision is due by ${day(page.dueOn)}.` : ""}`,
        };
      }
      const conditions = says.conditions.length;
      const title = {
        approve: "Approve it.",
        "approve-with-conditions": `Approve it, with ${inWords(conditions, "condition")}.`,
        "send-back": "Request changes.",
        reject: "Reject it.",
      }[says.result];
      return { by: chief, title, reason: says.summary };
    }
  }
}

/** Whether two are the same problem, before and after the chief reviewer gave it its number. */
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

/** Who has it next. The badge beside it says where it is. */
export function next(page: ReviewedDesign, may: May): string {
  const team = may.own ? "You" : page.team.name;
  const signer = may.carryOn || may.decide ? "You" : (page.team.architect ?? "A reviewer");
  return {
    incomplete: team,
    waiting: "A rules owner",
    queued: "The AI reviewers",
    reviewing: "The AI reviewers",
    stopped: signer,
    findings: may.decide ? "You" : team,
    decision: signer,
    changes: team,
    signed: "Nobody",
    rejected: "Nobody",
  }[page.status.key];
}

/** Open ones first, then the most serious. */
const RANK = { high: 0, medium: 1, low: 2 };
export const byUrgency = (findings: readonly DesignFinding[]) =>
  [...findings].sort(
    (a, b) =>
      Number(a.status !== "open") - Number(b.status !== "open") || RANK[a.level] - RANK[b.level],
  );

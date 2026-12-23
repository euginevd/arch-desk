import type { Tone } from "@arch-desk/ui";
import type { DesignFinding, DesignPart, Me, ReviewedDesign } from "../../api";
import { inWords } from "../../review-words";
import { when } from "../../when";

// What the review page says and lets this person do, worked out from what the server sent. The
// server checks every one of these again.

/** "security-architect@1.0.0" as people say it: "security reviewer". "Architect" is for people. */
export const agentWords = (ref: string): string =>
  (ref.split("@")[0] ?? ref).replace(/-architect$/, "-reviewer").replaceAll("-", " ");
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
  approve: "Sign",
  "approve-with-conditions": "Sign with conditions",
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
  /** Add a finding the agents didn't raise, while nobody has decided. */
  add: boolean;
  /** Say what it should come to, for whoever decides. Not for someone who can decide. */
  recommend: boolean;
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
      latest && own && can("designs.submit") && !(status && ["queued", "running"].includes(status)),
    claim: latest && own && can("findings.claim-fixed"),
    carryOn:
      latest &&
      can("reviews.carry-on") &&
      (status === "stopped" || (!page.review && !page.missing.length)),
    decide: open && can("decisions.decide"),
    add: open && can("findings.add"),
    recommend: open && can("decisions.recommend") && !can("decisions.decide"),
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
        by: "Named architect",
        title: may.own ? "Sent back to you." : "Sent back to the project team.",
        reason: decision?.decided?.reasons ?? "A new version starts again at intake.",
      };
    case "signed":
      return {
        by: "Named architect",
        title:
          decision?.status === "superseded"
            ? "Signed, then replaced by a later decision."
            : `Signed${decision?.says?.conditions.length ? `, with ${inWords(decision.says.conditions.length, "condition")}` : ""}. The team can build it.`,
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
        approve: "Sign it.",
        "approve-with-conditions": `Sign it, with ${inWords(conditions, "condition")}.`,
        "send-back": "Send it back.",
      }[says.result];
      return { by: chief, title, reason: says.summary };
    }
  }
}

/** How far it's got, for the row of steps. */
export function progress(page: ReviewedDesign): { steps: string[]; current: number } {
  const steps = ["Intake", "Architects", "Signed"];
  const status = page.review?.status;
  const current =
    !status || status === "sent-back" ? 0 : status === "drafted" ? 2 : status === "signed" ? 3 : 1;
  return { steps, current };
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

/** Where it is now, and who has it next. The header says both. */
export function now(page: ReviewedDesign, may: May): { tone: Tone; says: string; next: string } {
  const { review, missing } = page;
  const team = may.own ? "You" : page.team.name;
  const signer = may.carryOn || may.decide ? "You" : "A named architect";
  switch (review?.status) {
    case undefined:
      return missing.length
        ? { tone: "bad", says: "Needs more", next: team }
        : { tone: "neutral", says: "Waiting", next: "A rules owner" };
    case "queued":
      return { tone: "info", says: "In line", next: "The AI reviewers" };
    case "running":
      return { tone: "info", says: "In review", next: "The AI reviewers" };
    case "stopped":
      return { tone: "bad", says: "Stopped", next: signer };
    case "drafted":
      return may.decide
        ? { tone: "warn", says: "Ready to sign", next: signer }
        : { tone: "warn", says: "To be signed", next: signer };
    case "sent-back":
      return { tone: "warn", says: "Sent back", next: team };
    case "signed":
      return { tone: "good", says: "Signed", next: "Nobody" };
  }
}

/** Open ones first, then the most serious. */
const RANK = { high: 0, medium: 1, low: 2 };
export const byUrgency = (findings: readonly DesignFinding[]) =>
  [...findings].sort(
    (a, b) =>
      Number(a.status !== "open") - Number(b.status !== "open") || RANK[a.level] - RANK[b.level],
  );

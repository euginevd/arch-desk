import type { Tone } from "@arch-desk/ui";
import type { Stage } from "../../design-words";
import type {
  CaseOption,
  Me,
  PastRequest,
  RequestCosts,
  RequestKind,
  RequestResult,
  TrailStep,
  WorkRequest,
  WorkRequestSummary,
} from "../../api";
import { day } from "../../when";

/** They can check a request, back one or read them all, while the feature is on. */
export const seesRequests = (me: Me) =>
  me.features.includes("requests") && me.can.includes("requests.read");

/** Requests is all they can do in the Requester portal, so it's their Home there. */
export const onlyRequests = (me: Me) =>
  seesRequests(me) &&
  !(me.can.includes("designs.submit") && me.features.includes("architecture-team"));

export const RESULTS: Record<RequestResult, { says: string; means: string; tone: Tone }> = {
  "go-ahead": { says: "Go ahead", means: "On to a business case", tone: "good" },
  "use-existing": {
    says: "Use what we have",
    means: "We already have it",
    tone: "info",
  },
  "not-now": { says: "Not now", means: "It stops here", tone: "neutral" },
};
/** The step that puts it live, by its name in the trail (apps/api/src/trail.ts). */
const LIVE = "Put it live";
/** The same for one that retires a system. */
const OFF = "Switch it off";
/** What to call it once its case is signed, by the phase it's in. */
const AT_PHASE: Record<number, string> = {
  ...{ 2: "Mobilising", 3: "In design", 4: "Being built", 5: "Going live" },
  7: "Switching off",
};
export const stateOf = (request: WorkRequestSummary): { says: string; tone: Tone } => {
  const { status, result, own, sponsor, waits, asks, case: written } = request;
  if (asks) {
    return asks === "you"
      ? { says: "Question for you", tone: "warn" }
      : { says: "Waiting for an answer", tone: "info" };
  }
  if (written) {
    if (written.status === "signed") {
      const now = stepNow(request);
      if (waits) return { says: "Waiting for you", tone: "warn" };
      if (request.designs) return { says: "Ready to design", tone: "info" };
      if (request.takes) {
        return {
          says: request.takes === "build" ? "Ready to build" : "Ready to plan",
          tone: "info",
        };
      }
      if (request.trail.some(({ name, state }) => name === LIVE && state === "done")) {
        return request.retiredOn
          ? { says: "Retired", tone: "neutral" }
          : { says: "Live", tone: "good" };
      }
      if (request.trail.some(({ name, state }) => name === OFF && state === "done")) {
        return { says: "Retired", tone: "neutral" };
      }
      if (!now) return { says: "Done here", tone: "good" };
      return now.state === "stopped"
        ? { says: "Stopped", tone: "neutral" }
        : { says: AT_PHASE[now.phase] ?? "Case signed", tone: "good" };
    }
    if (written.status === "sent") {
      return waits
        ? { says: "Yours to sign", tone: "warn" }
        : { says: `With ${sponsor ?? "the sponsor"}`, tone: "info" };
    }
    if (written.writes) {
      return { says: written.returned ? "Sent back to you" : "Yours to write", tone: "warn" };
    }
    if (written.writer) return { says: `With ${written.writer}`, tone: "info" };
  }
  if (written?.takes) return { says: "Ready to write", tone: "info" };
  if (result) return RESULTS[result];
  switch (status) {
    case "open":
      return own
        ? { says: "Yours to finish", tone: "warn" }
        : { says: "Not sent yet", tone: "neutral" };
    case "reused":
      return { says: "Using what we have", tone: "info" };
    case "joined":
      return { says: "Joined another", tone: "info" };
    case "withdrawn":
      return { says: "Withdrawn", tone: "neutral" };
    default:
      // Amber is only for what this person has to do.
      return waits
        ? { says: "Waiting for you", tone: "warn" }
        : { says: `With ${sponsor ?? "the sponsor"}`, tone: "info" };
  }
};

/** How an earlier request went. */
export const OUTCOMES: Record<PastRequest["outcome"], { says: string; tone: Tone }> = {
  ...RESULTS,
  reused: { says: "Used what we have", tone: "info" },
  waiting: { says: "With a sponsor", tone: "info" },
};
export const SIZES = { small: "Small", medium: "Medium", large: "Large" } as const;

/** Every phase a request goes through, from the idea to switching it off (docs/journey). */
const PHASES = [
  ...["Initiate", "Business case", "Mobilise", "Design"],
  ...["Build and test", "Transition", "Operate", "Retire"],
];

/** The step it's at, or null once it's closed or every step is done. */
export const stepNow = ({ trail }: WorkRequestSummary): TrailStep | null =>
  trail.find(({ state }) => state === "now" || state === "stopped") ?? null;

/** Where a request is across the phases, or null once it closed before a business case. */
export function phasesOf(request: WorkRequestSummary): Stage[] | null {
  const { status, result, trail } = request;
  if (result !== "go-ahead" && status !== "open" && status !== "sent") return null;
  const now = stepNow(request);
  // With nobody holding it, everything up to the last step that's done is behind it.
  const last = trail.findLast(({ state }) => state === "done")?.phase ?? 0;
  return PHASES.map((name, at) => ({
    name,
    state: now
      ? at < now.phase
        ? "done"
        : at > now.phase
          ? "next"
          : now.state === "stopped"
            ? "stopped"
            : "now"
      : at <= last
        ? "done"
        : "next",
  }));
}

/** What's left after the case is signed, for whoever is looking. */
function afterSigning(request: WorkRequestSummary): string {
  const now = stepNow(request);
  const { trail } = request;
  if (request.designs) return "Pick it up to design";
  if (request.takes) return request.takes === "build" ? "Pick it up to build" : "Pick it up to run";
  const check = trail.at(-1);
  if (!now && check?.state === "next" && check.at) {
    return `Checked for benefits from ${day(check.at)}`;
  }
  if (!now) return "Every step here is done";
  if (now.state === "stopped") return `${now.who} said no`;
  if (!request.waits) return `Waiting on ${lower(now.who)}: ${lower(now.name)}`;
  return RECORDS.has(now.name) ? `Record it: ${lower(now.name)}` : now.name;
}
/** These are decided outside arch-desk, and written down here. */
export const RECORDS = new Set([
  ...["Agree to buy or build", "Agree how to retire it", "Approve the money"],
  ...["Name the team", "Sign the plan", "Release the money"],
]);
/** What this person has to do on the build page, one line each. Empty when it's all with others. */
export function yourPart({ delivery, approvals, waits }: WorkRequest, confirms: boolean): string[] {
  const build = delivery?.build;
  if (!build || delivery.liveAt) return [];
  const { conditions, musts, changes } = build;
  const open = conditions.filter(({ done }) => !done);
  const isShown = ({ evidence }: (typeof open)[number]) => evidence.at(-1)?.kind === "evidence";
  const unshown = open.filter((each) => !isShown(each)).length;
  const toConfirm = open.length - unshown;
  const untested = musts.filter(({ passed }) => !passed).length;
  const unanswered = changes.filter(({ answer }) => !answer).length;
  const refused = approvals.find(({ step, agreed }) => step === "results" && !agreed);
  return [
    ...(delivery.answers && unanswered
      ? [`Say whether the signed design still covers ${one(unanswered, "change")}.`]
      : []),
    ...(delivery.links && !unanswered && changes.some(({ answer }) => answer?.covered === false)
      ? ["Send in a new version of the design and get it signed."]
      : []),
    ...(delivery.leads
      ? [
          ...(unshown ? [`Say what shows ${one(unshown, "condition")} ${are(unshown)} met.`] : []),
          ...(untested ? [`Add a passed test for ${one(untested, "must-have")}.`] : []),
          ...(waits && refused && !unshown && !untested
            ? [`Test again: ${refused.who} didn't accept the results.`]
            : []),
        ]
      : []),
    ...(confirms && toConfirm
      ? [`Check what was shown for ${one(toConfirm, "condition")}, then confirm.`]
      : []),
  ];
}
const are = (n: number) => (n === 1 ? "is" : "are");

/** Mid-sentence, unless it starts with someone's name. */
export const lower = (words: string) =>
  words.replace(
    /^(?:An?|The|Answer|Decide|Whoever|Someone|Raise|Back|Write|Sign|Agree|Approve|Pick|Finish|Design|Name|Release|Build|Confirm|Accept|Put|Check|Change|Restart)\b/,
    (first) => first.toLowerCase(),
  );

/** Nobody has it, and this person could pick it up. Its sponsor can too, but an analyst comes first. */
export const picksUp = ({ takes, designs, backs, case: written }: WorkRequestSummary): boolean =>
  takes !== null || designs || (written?.takes === true && !(backs && written.analysts));
/** Whoever a question is with: the case's writer once it's signed, and until then whoever raised it. */
export const whoAnswers = ({ by, case: written }: WorkRequestSummary): string =>
  written?.status === "signed" ? (written.writer ?? "the analyst") : by;

/** What happens next, in a few words. */
export const nextOf = (request: WorkRequestSummary): string => {
  const { status, result, own, sponsor, waits, asks, case: written } = request;
  if (written) {
    if (asks === "you") {
      return written.status === "signed"
        ? "Answer the architect"
        : `Answer ${written.writer ?? "the analyst"}`;
    }
    if (asks === "them") return `Waiting on ${whoAnswers(request)} to answer`;
    if (written.status === "signed") return afterSigning(request);
    if (written.status === "sent") {
      return waits ? "Sign the business case" : `Waiting on ${sponsor ?? "the sponsor"} to sign`;
    }
    if (written.writes) return "Finish the business case";
    if (written.writer) return `${written.writer} is writing the case`;
    return written.takes ? "Write the business case" : "Waiting for a business case";
  }
  if (result === "go-ahead") return "Ready for a business case";
  if (result || status === "reused" || status === "withdrawn") return "Closed";
  if (status === "joined") return "Follow the one you joined";
  if (asks === "you") return `Answer ${sponsor ?? "the sponsor"}`;
  if (asks === "them") return `Waiting on ${whoAnswers(request)} to answer`;
  if (status === "open") return own ? "Finish it and pick a sponsor" : "Not sent yet";
  return waits ? "Decide whether to back it" : `Waiting on ${sponsor ?? "the sponsor"}`;
};

/** Which list a request goes under, for whoever is looking. */
export type Group =
  "waiting" | "queue" | "designs" | "takes" | "yours" | "backs" | "writes" | "others";
export const groupOf = (request: WorkRequestSummary): Group => {
  const { waits, asks, own, backs, status, case: written } = request;
  // One they haven't sent goes nowhere until they finish it.
  if (waits || asks === "you" || (own && status === "open")) return "waiting";
  if (request.designs) return "designs";
  if (request.takes) return "takes";
  if (own) return "yours";
  if (backs) return "backs";
  if (written?.takes) return "queue";
  return written?.writes ? "writes" : "others";
};

/** What each kind of option is called. */
export const OPTIONS: Record<CaseOption["kind"], string> = {
  nothing: "To compare with",
  reuse: "Use what we have",
  buy: "Buy",
  build: "Build",
  other: "Something else",
};
export const dollars = (n: number | null) =>
  n === null ? "Not worked out" : `${n < 0 ? "-" : ""}$${count(Math.abs(n))}`;
/** What an option saves over three years, less what it costs. */
export const overThree = ({
  once,
  yearly,
  saves,
}: CaseOption): { says: string; means: string | null } => {
  if (once === null || yearly === null || saves === null) return { says: "Not yet", means: null };
  const left = (saves - yearly) * 3 - once;
  return {
    says: dollars(Math.abs(left)),
    means: left === 0 ? null : left > 0 ? "better off" : "worse off",
  };
};

const count = (n: number) => n.toLocaleString("en-AU");
const one = (n: number, word: string) => `${count(n)} ${word}${n === 1 ? "" : "s"}`;
/** What the problem costs, with the sum behind it. */
export function costWords(costs: RequestCosts): { says: string; sum: string } {
  const { times, per, minutes, hourly, hoursAYear, people, dollarsAYear } = costs;
  const about =
    people >= 1 ? `, or about ${one(people, "full-time person").replace("persons", "people")}` : "";
  return {
    says:
      dollarsAYear === null
        ? `About ${one(hoursAYear, "hour")} a year${about}`
        : `About $${count(dollarsAYear)} a year, in ${one(hoursAYear, "hour")} of work${about}`,
    sum: `${count(times)} a ${per}, ${one(minutes, "minute")} each${hourly === null ? "" : `, at $${count(hourly)} an hour`}.${per === "day" ? " Counts 250 working days a year." : ""}${about ? " A full-time person works about 1,700 hours." : ""}`,
  };
}

/** What it can be. */
export const KINDS: Record<RequestKind, { says: string }> = {
  new: { says: "Something new" },
  upgrade: { says: "An upgrade" },
  tool: { says: "A tool to buy" },
  service: { says: "A business service" },
  replacement: { says: "A replacement" },
  retire: { says: "A system to retire" },
};

/** Every question. Each answer is a pick, so there's nothing to fill in. */
const QUESTIONS = {
  cost: {
    key: "cost",
    ask: "Roughly what would it cost?",
    choices: [
      ["under-50k", "Under $50,000"],
      ["50k-500k", "$50,000 to $500,000"],
      ["over-500k", "More than $500,000"],
      ["unknown", "I don't know yet"],
    ],
  },
  data: {
    key: "data",
    ask: "What information would it touch?",
    choices: [
      ["none", "Nothing private"],
      ["internal", "Internal documents"],
      ["personal", "People's details"],
      ["sensitive", "Health or money details"],
      ["unknown", "I don't know yet"],
    ],
  },
  reliedOnBy: {
    key: "reliedOnBy",
    ask: "Who would rely on it?",
    choices: [
      ["team", "My team"],
      ["organisation", "Staff in many teams"],
      ["customers", "Customers"],
      ["unknown", "I don't know yet"],
    ],
  },
  change: {
    key: "change",
    ask: "What's being changed?",
    choices: [
      ["version", "It's a newer version of the same thing"],
      ["features", "It would do something new"],
      ["data", "It would hold or share more information"],
      ["place", "It would run somewhere else"],
      ["unknown", "I don't know yet"],
    ],
  },
  vendor: {
    key: "vendor",
    ask: "Do we already buy from this vendor?",
    choices: [
      ["known", "Yes, we do"],
      ["new", "No, they'd be new"],
      ["unknown", "Nobody's picked yet"],
    ],
  },
} as const;

/** The three each kind is asked. The server has the same list (apps/api/src/early-check.ts). */
const USUAL = [QUESTIONS.cost, QUESTIONS.data, QUESTIONS.reliedOnBy];
type Question = {
  [K in keyof typeof QUESTIONS]: Omit<(typeof QUESTIONS)[K], "ask"> & { ask: string };
}[keyof typeof QUESTIONS];
const ASKS: Record<RequestKind, readonly Question[]> = {
  new: USUAL,
  upgrade: [QUESTIONS.cost, QUESTIONS.change, QUESTIONS.reliedOnBy],
  tool: [QUESTIONS.cost, QUESTIONS.data, QUESTIONS.vendor],
  service: USUAL,
  replacement: USUAL,
  // The same three, about something that's already there.
  retire: [
    { ...QUESTIONS.cost, ask: "Roughly what would it cost to retire?" },
    { ...QUESTIONS.data, ask: "What information does it hold?" },
    { ...QUESTIONS.reliedOnBy, ask: "Who relies on it now?" },
  ],
};
export const questionsFor = ({ kind }: WorkRequestSummary) => ASKS[kind];

/** What was asked and answered, in words. */
export const answered = (request: WorkRequest) =>
  questionsFor(request).flatMap(({ key, ask, choices }) => {
    const says = choices.find(([id]) => id === request.answers[key])?.[1];
    return says ? [{ key, ask, says }] : [];
  });

/** The most the server takes. */
const MOST_DOLLARS = 9_999_999_999;
const TIMES: Record<string, number> = { "": 1, k: 1e3, thousand: 1e3, m: 1e6, million: 1e6 };
/** "$1,500", "22k" or "1.2 million" in whole dollars. Null when it isn't an amount. */
export function dollarsIn(typed: string): number | null {
  const found = /^\$?(\d+(?:\.\d*)?|\.\d+)(k|thousand|m|million)?$/i.exec(
    typed.replaceAll(/[\s,]/g, ""),
  );
  if (!found) return null;
  const amount = Math.round(Number(found[1]) * (TIMES[(found[2] ?? "").toLowerCase()] ?? 1));
  return amount <= MOST_DOLLARS ? amount : null;
}

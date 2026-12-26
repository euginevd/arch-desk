import type { Found, Join, Roadmap } from "@arch-desk/portfolio";
import { running } from "@arch-desk/portfolio";
import type { LibraryPage, System } from "@arch-desk/schemas";

// The demo's list of systems, and what the planners say about it. All of it is made up. It's held to
// the same checks as a real planner's answer, so no figure here is one the list doesn't give.

const inDays = (days: number) =>
  new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

const system = (
  code: string,
  name: string,
  over: Partial<System> & Pick<System, "about">,
): System => ({
  code,
  name,
  company: null,
  owner: null,
  lifecycle: "in use",
  runsOn: "Own servers",
  dataClass: "Internal",
  recoveryTier: "2",
  yearlyCost: null,
  endOfLife: null,
  ...{ planned: null, live: null, phaseOut: null, plan: null },
  design: null,
  path: `systems/${code.toLowerCase()}.md`,
  ...over,
});

/** A few dates are counted from the day the demo loads, so something is always about to end. */
export const demoSystems = (): System[] => [
  system("APP", "Banking app", {
    owner: "Head of operations",
    runsOn: "The cloud, in the home region",
    dataClass: "Restricted",
    recoveryTier: "1",
    yearlyCost: 260_000,
    endOfLife: inDays(1500),
    about: "Where customers see their accounts and make payments.",
  }),
  system("ARC", "Letter archive", {
    owner: "Head of operations",
    yearlyCost: 38_000,
    endOfLife: inDays(1400),
    about: "Keeps scanned letters and finds them again. One team uses it.",
  }),
  system("COR", "Core banking", {
    owner: "Head of technology",
    dataClass: "Restricted",
    recoveryTier: "1",
    yearlyCost: 510_000,
    endOfLife: inDays(230),
    about: "Holds every account, what's in it and what it costs a customer.",
  }),
  system("DOC", "Document store", {
    owner: "Head of data",
    runsOn: "The cloud, in the home region",
    yearlyCost: 85_000,
    endOfLife: inDays(1600),
    about: "Keeps documents and finds them again. Every team uses it.",
  }),
  system("FAX", "Fax gateway", {
    lifecycle: "retired",
    about: "Turned faxes into email. Nobody has sent one since it was switched off.",
  }),
  system("LND", "Lending system", {
    owner: "Head of lending",
    runsOn: "The cloud, in the home region",
    dataClass: "Restricted",
    recoveryTier: "1",
    yearlyCost: 420_000,
    endOfLife: inDays(1800),
    about: "Takes each loan from the first form to the last repayment.",
  }),
  system("PAY", "Overnight payments", {
    owner: "Head of finance",
    dataClass: "Restricted",
    recoveryTier: "1",
    endOfLife: inDays(1100),
    about: "Makes payments every night. It calls core banking for each one, one at a time.",
  }),
  system("PHN", "Contact centre phones", {
    owner: "Head of operations",
    yearlyCost: 140_000,
    endOfLife: inDays(-24),
    about: "Answers calls and sends each one to the right team.",
  }),
  system("RPT", "Reporting", {
    owner: "Head of finance",
    yearlyCost: 120_000,
    endOfLife: inDays(1300),
    about: "Builds the monthly reports. Someone types the interest rates in by hand.",
  }),
  system("RTE", "Interest rates sheet", {
    runsOn: "A shared drive",
    about: "Holds the interest rates. The team opens it with one shared login.",
  }),
];

/** What the made-up company does, and which systems do it. */
export const DEMO_CAPABILITIES: LibraryPage = {
  id: "capabilities",
  kind: "capabilities",
  name: "Business capabilities",
  about: "What the company does, and the systems behind it.",
  text: `| Capability | Systems | Current | Target |
| --- | --- | --- | --- |
| Accounts | [Core banking](../systems/cor.md), [Banking app](../systems/app.md) | Steady | Strong |
| Lending | [Lending system](../systems/lnd.md), [Interest rates sheet](../systems/rte.md) | Steady | Strong |
| Payments | [Overnight payments](../systems/pay.md) | Basic | Steady |
| Customer service | [Contact centre phones](../systems/phn.md) | Basic | Steady |
| Records | [Document store](../systems/doc.md), [Letter archive](../systems/arc.md) | Steady | Steady |
| Reporting | [Reporting](../systems/rpt.md), [Interest rates sheet](../systems/rte.md) | Basic | Steady |`,
  path: "docs/business.md",
};

const dateOf = (systems: readonly System[], code: string) =>
  systems.find((each) => each.code === code)?.endOfLife ?? "";
/** Designs that were signed in the demo are in the list too. Nothing here calls for changing one. */
const blank = (systems: readonly System[], field: "owner" | "endOfLife") =>
  running(systems)
    .filter((each) => each[field] === null)
    .map((each) => each.code);

export interface PlannersSaid {
  found: Found;
  roadmap: Roadmap;
  join: Join;
}

type Results = Partial<Record<string, Omit<Join["results"][number], "system">>>;
const joined = (
  systems: readonly System[],
  results: Results,
  words: Omit<Join, "results">,
): Join => ({
  ...words,
  results: running(systems).map(({ code, path }) => ({
    system: code,
    ...(results[code] ?? {
      result: "keep",
      replacedBy: null,
      why: path
        ? "Nothing in the list calls for a change."
        : "Its design is signed, and it isn't running yet.",
    }),
  })),
});

/** What every plan finds. The two plans differ in what they do about it. */
const found = (systems: readonly System[]): Found => {
  const [phones, policy] = [dateOf(systems, "PHN"), dateOf(systems, "COR")];
  return {
    noOwner: blank(systems, "owner"),
    noEndOfLife: blank(systems, "endOfLife"),
    findings: [
      {
        kind: "double-up",
        title: "Two systems keep documents",
        systems: ["ARC", "DOC"],
        rule: null,
        evidence: [
          { system: "ARC", quote: "Keeps scanned letters and finds them again." },
          { system: "DOC", quote: "Keeps documents and finds them again." },
        ],
        why: "Both keep documents and search them, and only one is used by every team.",
        fix: "Move the letters into the document store, then retire the archive.",
      },
      {
        kind: "end-of-life",
        title: "The phones are out of support",
        systems: ["PHN"],
        rule: null,
        evidence: [{ system: "PHN", quote: `end of life: ${phones}` }],
        why: "A fault in the phones won't be fixed by the supplier now.",
        fix: "Choose a new phone system, and move the contact centre to it.",
      },
      {
        kind: "end-of-life",
        title: "Core banking's support is about to end",
        systems: ["COR"],
        rule: null,
        evidence: [{ system: "COR", quote: `end of life: ${policy}` }],
        why: "Lending, payments and the banking app all depend on it.",
        fix: "Move it to a version that's still supported.",
      },
      {
        kind: "technical-debt",
        title: "Interest rates sit behind one shared login",
        systems: ["RTE"],
        rule: "STD-903",
        evidence: [{ system: "RTE", quote: "The team opens it with one shared login." }],
        why: "Nobody can tell who changed a rate that every customer pays.",
        fix: "Hold the rates in core banking, where each person signs in as themselves.",
      },
      {
        kind: "technical-debt",
        title: "Payments call core banking one at a time",
        systems: ["PAY"],
        rule: "PAT-901",
        evidence: [{ system: "PAY", quote: "It calls core banking for each one, one at a time." }],
        why: "When core banking is slow, nothing is paid that night.",
        fix: "Take account changes from the shared queue.",
      },
      {
        kind: "technical-debt",
        title: "Rates are typed into the reports by hand",
        systems: ["RPT"],
        rule: null,
        evidence: [{ system: "RPT", quote: "Someone types the interest rates in by hand." }],
        why: "One slip puts a wrong rate in every report.",
        fix: "Read the rates from where they're held.",
      },
    ],
    costs: running(systems).map(({ code, yearlyCost }) => ({ system: code, yearly: yearlyCost })),
    options: [
      {
        title: "Stop paying for the letter archive",
        stops: ["ARC"],
        why: "The document store already does this work.",
      },
    ],
    checked:
      "Every owner, date and cost, and what each system does. Overnight payments and the interest rates have no cost.",
  };
};

const PHONES = (systems: readonly System[]): Roadmap["steps"][number] => ({
  title: "Replace the contact centre phones",
  change: "replace",
  systems: ["PHN"],
  by: dateOf(systems, "PHN"),
  waitsFor: [],
  why: "Their support has ended already, so this can't wait for anything else.",
});
const LETTERS: Roadmap["steps"][number] = {
  title: "Move the letters, then retire the archive",
  change: "retire",
  systems: ["ARC"],
  by: null,
  waitsFor: [],
  why: "The document store does the same job, and nothing else depends on the archive.",
};
const PHONES_RESULT = {
  result: "replace",
  replacedBy: null,
  why: "Support has ended. Nothing in the list can take over yet.",
} as const;
const ARCHIVE_RESULT = {
  result: "retire",
  replacedBy: "DOC",
  why: "The document store does the same job for every team.",
} as const;

/** The plan that waits for a decision. */
export const thePlan = (systems: readonly System[]): PlannersSaid => ({
  found: found(systems),
  roadmap: {
    steps: [
      PHONES(systems),
      {
        title: "Move core banking to a supported version",
        change: "improve",
        systems: ["COR"],
        by: dateOf(systems, "COR"),
        waitsFor: [],
        why: "Three other systems depend on it, and its support is about to end.",
      },
      LETTERS,
      {
        title: "Send account changes to payments by queue",
        change: "improve",
        systems: ["PAY"],
        by: null,
        waitsFor: [2],
        why: "Core banking has to be on its new version before it can send changes out.",
      },
      {
        title: "Hold interest rates in core banking",
        change: "replace",
        systems: ["RTE"],
        by: null,
        waitsFor: [2],
        why: "It ends the shared login. The new version has to be in first.",
      },
      {
        title: "Read the rates straight into the reports",
        change: "improve",
        systems: ["RPT"],
        by: null,
        waitsFor: [5],
        why: "The rates have to be in one place before a report can read them.",
      },
    ],
    clashes: [
      {
        steps: [4, 5],
        text: "Payments and the interest rates both change core banking, and both wait for the same step. Its owner has to say which goes first.",
      },
    ],
  },
  join: joined(
    systems,
    {
      PHN: PHONES_RESULT,
      ARC: ARCHIVE_RESULT,
      COR: {
        result: "improve",
        replacedBy: null,
        why: "It does its job, and only needs a version that's still supported.",
      },
      PAY: {
        result: "improve",
        replacedBy: null,
        why: "It works, but one slow night stops every payment.",
      },
      RTE: {
        result: "replace",
        replacedBy: "COR",
        why: "Core banking can hold the rates, with a sign-in for each person.",
      },
      RPT: {
        result: "improve",
        replacedBy: null,
        why: "It should read the rates, not be told them.",
      },
    },
    {
      summary:
        "Replace the phones now, because their support has ended. Then bring core banking up to date: payments, interest rates and reporting all wait for it.",
      disagreements: [
        {
          systems: ["RTE"],
          text: "The findings call for the interest rates sheet to go. Nobody can say what that saves, because the list has no cost for it.",
        },
      ],
    },
  ),
});

/** The one before it, signed. It only dealt with what couldn't wait. */
export const theLastPlan = (systems: readonly System[]): PlannersSaid => {
  return {
    found: found(systems),
    roadmap: {
      steps: [
        PHONES(systems),
        {
          title: "Give everyone their own way to the rates",
          change: "improve",
          systems: ["RTE"],
          by: null,
          waitsFor: [],
          why: "One shared login breaks a must.",
        },
      ],
      clashes: [],
    },
    join: joined(
      systems,
      {
        PHN: PHONES_RESULT,
        RTE: {
          result: "improve",
          replacedBy: null,
          why: "Each person needs their own sign-in, wherever the rates are held.",
        },
      },
      { summary: "Only what can't wait: the phones, and the shared login.", disagreements: [] },
    ),
  };
};

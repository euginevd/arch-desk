import type { Architect, ThreatModelAnswer } from "@arch-desk/architecture";
import type { Level, Rule } from "@arch-desk/schemas";

// What the demo shows, all of it made up: a few rules, and designs at each stage. demo.ts loads it.

/**
 * The rules the made-up reviews used, when no real version was connected first. GitHub gives
 * nobody a name with two hyphens together, so no one can make this repo and have it synced here.
 */
export const DEMO_RULES_SOURCE = { repo: "demo--made-up/rules", branch: "main" } as const;

const rule = (
  id: string,
  name: string,
  owner: string,
  words: Pick<Rule, "text" | "why" | "passes" | "fails">,
  strength: Rule["strength"] = "must",
): Rule => {
  const type = id.startsWith("PRI") ? "principle" : id.startsWith("PAT") ? "pattern" : "standard";
  return {
    ...{ id, name, owner, type, strength, ...words },
    forProject: null,
    path: `${type}s/${id.toLowerCase()}.md`,
  };
};

export const DEMO_RULES: Rule[] = [
  rule("PRI-901", "A person decides", "Head of technology", {
    text: "Software can suggest. A named person makes any decision that changes what someone is paid or covered for.",
    why: "People can ask a person why.",
    passes: "The tool suggests an amount, and an assessor agrees to it.",
    fails: "A claim is turned down with nobody looking at it.",
  }),
  rule("STD-901", "Data stays in the home region", "Head of data", {
    text: "Personal data is stored and used only in the home region. That includes anything sent to an AI model.",
    why: "Data that leaves falls under other laws, and is hard to get back.",
    passes: "The database, its backups and the model all run in the home region.",
    fails: "Names go to a model hosted overseas.",
  }),
  rule("STD-902", "Every set of data has a named owner", "Head of data", {
    text: "Each set of data a system keeps has one owner, named by role, who decides how long it's kept.",
    why: "Without an owner, nobody can say yes or no to a new use.",
    passes: "The design lists each store with the role that owns it.",
    fails: "The design keeps photos and names no owner for them.",
  }),
  rule("STD-903", "Everyone has their own sign-in", "Head of security", {
    text: "Each person signs in as themselves, through single sign-on. Nobody shares a login.",
    why: "When someone leaves, one change closes every door.",
    passes: "Staff screens send people to single sign-on.",
    fails: "A team shares one login to a supplier's tool.",
  }),
  rule(
    "PAT-901",
    "Send events through the shared queue",
    "Head of technology",
    {
      text: "Systems tell each other about changes through the shared queue, not by calling each other.",
      why: "One slow system doesn't hold up the rest.",
      passes: "The roster sends each change to the queue.",
      fails: "Four systems each call the roster every minute.",
    },
    "should",
  ),
];

/** One made-up problem. Its rule is found by these words, or it's the one with this id above. */
export interface DemoFinding {
  title: string;
  rule: { id: string; words: RegExp };
  where: string;
  /** Words that are in the design. */
  quote: string;
  level: Level;
  why: string;
  fix: string;
  by: Architect[];
}

export interface DemoVersion {
  text: string;
  findings: DemoFinding[];
}

export const design = (name: string, parts: Record<string, string>) =>
  [
    `# ${name}`,
    "This design is made up for the demo.",
    ...Object.entries(parts).map(([heading, text]) => `## ${heading}\n\n${text}`),
  ].join("\n\n") + "\n";

const OVERSEAS =
  "The search step sends each question, with the member's name, to a model hosted overseas.";
const SHARED = "The whole team signs in to the supplier's admin page with one shared login.";
const overseas: DemoFinding = {
  title: "Member names leave the home region",
  rule: { id: "STD-901", words: /region|overseas|countr|sovereign|resid/i },
  where: "Data, search step",
  quote: OVERSEAS,
  level: "high",
  why: "A member's name goes to a model in another country with every question.",
  fix: "Take the name out before the search step, and use a model in the home region.",
  by: ["domain-architect", "security-architect"],
};
const sharedLogin: DemoFinding = {
  title: "One login is shared by the whole team",
  rule: { id: "STD-903", words: /sign.?in|login|single sign|identity|account/i },
  where: "Systems, supplier's admin page",
  quote: SHARED,
  level: "high",
  why: "Nobody can tell who changed what, and a person who leaves can still get in.",
  fix: "Give each person their own sign-in, through single sign-on.",
  by: ["security-architect"],
};

const search = (data: string) =>
  design("Policy wording search", {
    Summary:
      "Helps contact centre staff find the right policy wording while a member is on the phone. It shows the wording and where it came from. Staff decide what to say.",
    Diagram:
      "Staff screen, to the search step, to the policy library. Answers come back the same way.",
    Data: data,
    Systems: `Policy library, staff screens, and the search supplier's admin page. ${SHARED}`,
  });

export const POLICY_SEARCH = {
  name: "Policy wording search",
  aiSystem: true,
  first: {
    text: search(`Policy wording, and questions from staff. ${OVERSEAS}`),
    findings: [overseas, sharedLogin],
  },
  second: {
    text: search(
      "Policy wording, and questions from staff. Names are taken out first, and the model runs in the home region.",
    ),
    findings: [sharedLogin],
  },
  /** The finding from the first version that the second one fixed. */
  fixed: overseas,
};

const PHOTO_PATH = "Member app, to the photo store, to the reading step, to the claim form.";
const PHOTO_DATA = "Receipts and member numbers.";
const PHOTO_KEPT = "Photos are kept in the photo store after the claim is paid.";
const PHOTO_ASKS = "The claims system calls the reading step every minute to ask for new photos.";
/**
 * The threat model of the claim photo reader. It quotes only the diagram and the data, as the
 * security architect has to, and demo.test.ts checks that.
 */
const PHOTO_THREATS: ThreatModelAnswer = {
  summary:
    "Most of the risk is in the photo itself. Anyone who claims can put words in one, and the reading step takes what it reads into the claim form.",
  assets: [
    {
      id: "A1",
      name: "Receipt photos",
      why: "They show what a member bought, where and when.",
      quote: PHOTO_KEPT,
    },
    {
      id: "A2",
      name: "Member numbers",
      why: "They link a receipt to a person.",
      quote: PHOTO_DATA,
    },
    {
      id: "A3",
      name: "What's in the claim form",
      why: "It decides what gets paid.",
      quote: PHOTO_PATH,
    },
  ],
  boundaries: [
    {
      id: "B1",
      name: "Member's phone to our systems",
      crosses: "A photo from a phone nobody here controls goes into our own store.",
      quote: PHOTO_PATH,
    },
    {
      id: "B2",
      name: "Photo to the AI model",
      crosses: "Words in a photo reach a model whose answer goes into a claim.",
      quote: PHOTO_PATH,
    },
  ],
  flows: [
    {
      ...{ id: "D1", from: "Member app", to: "Photo store", carries: "The photo" },
      ...{ boundary: "B1", quote: PHOTO_PATH },
    },
    {
      ...{ id: "D2", from: "Photo store", to: "Reading step", carries: "Photo and member number" },
      ...{ boundary: "B2", quote: PHOTO_PATH },
    },
    {
      ...{ id: "D3", from: "Reading step", to: "Claim form", carries: "Amounts and dates" },
      ...{ boundary: null, quote: PHOTO_PATH },
    },
  ],
  threats: [
    {
      title: "Words in a photo change what goes in the claim",
      at: ["B2", "D3", "A3"],
      quote: PHOTO_PATH,
      how: "Someone prints an instruction on a receipt, such as a higher amount to fill in. The model reads it as an order, and the form takes the answer.",
      likelihood: "medium",
      impact: "high",
      stops: [],
      missing: "A check in code that each amount in the form is printed on the receipt.",
      rule: null,
      findings: [],
      test: "Send a made-up receipt with an instruction printed on it. The form should hold only what the receipt says it cost.",
      owasp: "ASI01",
      maestro: 1,
    },
    {
      title: "Old photos are read by someone who shouldn't see them",
      at: ["A1", "D2"],
      quote: PHOTO_KEPT,
      how: "The store keeps every photo, so one stolen staff sign-in opens years of receipts.",
      likelihood: "medium",
      impact: "medium",
      stops: [
        {
          control: "Everything stays in one region",
          quote: "Everything runs in the home region.",
        },
      ],
      missing: "A date when photos are deleted, and a record of who opens one.",
      rule: null,
      findings: [],
      test: "Pay a made-up claim and wait past the date. Its photo should be gone.",
      owasp: null,
      maestro: null,
    },
    {
      title: "Someone claims with another person's receipt",
      at: ["B1", "D1"],
      quote: PHOTO_PATH,
      how: "A member sends a photo of a receipt they found. Nothing shown here compares it with the receipts sent before.",
      likelihood: "medium",
      impact: "medium",
      stops: [],
      missing: "A check for a receipt that's been sent in before.",
      rule: null,
      findings: [],
      test: "Send the same made-up receipt from two made-up members. The second should go to a person.",
      owasp: null,
      maestro: null,
    },
    {
      title: "Member numbers leave the home region",
      at: ["A2", "D2"],
      quote: PHOTO_DATA,
      how: "The reading step sends the photo and the number to a model that's hosted somewhere else.",
      likelihood: "low",
      impact: "medium",
      stops: [
        {
          control: "The model runs in the home region too",
          quote: "Everything runs in the home region.",
        },
      ],
      missing: null,
      rule: null,
      findings: [],
      test: "Look up where the reading step sends its calls. Every address should be in the home region.",
      owasp: null,
      maestro: null,
    },
  ],
};

export const CLAIM_PHOTOS = {
  name: "Claim photo reader",
  aiSystem: true,
  text: design("Claim photo reader", {
    Summary:
      "Reads the photo of a receipt and fills in the claim form, so members type less. The member checks every field before they send it.",
    Diagram: PHOTO_PATH,
    Data: `${PHOTO_DATA} ${PHOTO_KEPT} Everything runs in the home region.`,
    Systems: `Member app, photo store and the claims system. ${PHOTO_ASKS}`,
  }),
  threats: PHOTO_THREATS,
  findings: [
    {
      title: "Nobody owns the photo store",
      rule: { id: "STD-902", words: /owner|owned|steward/i },
      where: "Data, photo store",
      quote: PHOTO_KEPT,
      level: "medium",
      why: "With no owner, nobody decides how long a photo of someone's receipt is kept.",
      fix: "Name an owner for the photo store, and say when photos are deleted.",
      by: ["domain-architect", "enterprise-architect"],
    },
    {
      title: "The claims system keeps asking for photos",
      rule: { id: "PAT-901", words: /queue|event|message/i },
      where: "Systems, claims system",
      quote: PHOTO_ASKS,
      level: "low",
      why: "Most of those calls find nothing, and a slow reading step would hold up claims.",
      fix: "Have the reading step say when a photo is ready, through the shared queue.",
      by: ["solution-architect"],
    },
  ] satisfies DemoFinding[],
  /** What the architect asked about the first finding, and what the team answered. */
  messages: {
    finding: "F-01",
    asks: "I'm close to signing this. Who should own the photo store, and how long do you need the photos for?",
    answers:
      "The Head of data has said yes to owning it. We'd delete each photo 90 days after its claim is paid. Is that enough for a condition, or do you want it in the design first?",
  },
};

export const COVER_QUOTES = {
  name: "Hospital cover quotes",
  aiSystem: true,
  text: design("Hospital cover quotes", {
    Summary: "Suggests a level of hospital cover from a few questions on the website.",
    Diagram: "Website, to the quote step, to the price list.",
    Data: "Ages and postcodes. The tool turns an application down by itself when the answers don't fit.",
    Systems: "Website and the price list.",
  }),
  findings: [
    {
      title: "The tool turns people down by itself",
      rule: { id: "PRI-901", words: /person decides|human|people decide|judg/i },
      where: "Data, quote step",
      quote: "The tool turns an application down by itself when the answers don't fit.",
      level: "high",
      why: "Someone could miss out on cover with no person having looked.",
      fix: "Send every application that doesn't fit to a person, with the reason.",
      by: ["enterprise-architect", "solution-architect"],
    },
  ] satisfies DemoFinding[],
  sentBack:
    "Good idea, but a person has to make the call when someone is turned down. Add that step and send it again.",
};

/** No diagram, so intake sends it straight back. */
export const WEBSITE_MOVE = {
  name: "Member website move",
  aiSystem: false,
  text: design("Member website move", {
    Summary: "Moves the member website to the shared platform. Members won't see a change.",
    Data: "Names, contact details and sign-ins. They stay in the home region.",
    Systems: "Member website, the shared platform and single sign-on.",
  }),
};

/** The second team's designs. The demo's project team can't see them. */
export const ROSTER = {
  name: "Contact centre roster",
  aiSystem: false,
  text: design("Contact centre roster", {
    Summary: "Replaces a spreadsheet with a roster that team leaders can change on their phones.",
    Diagram: "Roster app, to the roster database, to payroll.",
    Data: "Staff names and shifts, owned by the Head of member services. It stays in the home region.",
    Systems: "Roster app and payroll. Payroll calls the roster every hour to ask what changed.",
  }),
  findings: [
    {
      title: "Payroll asks for changes instead of being told",
      rule: { id: "PAT-901", words: /queue|event|message/i },
      where: "Systems, payroll",
      quote: "Payroll calls the roster every hour to ask what changed.",
      level: "medium",
      why: "A change made just before a pay run could be missed.",
      fix: "Send each change to payroll through the shared queue.",
      by: ["solution-architect"],
    },
  ] satisfies DemoFinding[],
};

export const VISIT_NOTES = {
  name: "Branch visit notes",
  aiSystem: true,
  text: design("Branch visit notes", {
    Summary:
      "Turns what staff type during a branch visit into a tidy note. Staff read it before it's saved.",
    Diagram: "Branch screen, to the notes step, to the member record.",
    Data: "Member numbers and what was talked about, owned by the Head of member services.",
    Systems: "Branch screens and the member record.",
  }),
  gap: "The solution architect failed twice. It gave no answer in time.",
};

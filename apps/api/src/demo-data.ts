import type { Architect, ThreatModelAnswer } from "@arch-desk/architecture";
import type { Level, Rule } from "@arch-desk/schemas";

// What the demo shows, all of it made up: a few rules, and designs at each stage. demo.ts loads it.

/**
 * The rules the made-up reviews used, when no real version was connected first. GitHub gives
 * nobody a name with two hyphens together, so no one can make this repo and have it synced here.
 */
export const DEMO_RULES_SOURCE = {
  repo: "financial--group/architecture-standards",
  branch: "main",
} as const;

/** Where the demo's rules said they came from before. A demo loaded back then still says it. */
export const OLD_RULES_SOURCES = ["demo--made-up/rules", "demo--bank/architecture-standards"];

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
    text: "Software can suggest. A named person makes any decision that changes a customer's money, or gets them reported.",
    why: "People can ask a person why.",
    passes: "The tool drafts a report, and an analyst decides.",
    fails: "A loan is turned down with nobody looking at it.",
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
    fails: "The design keeps evidence and names no owner for it.",
  }),
  rule("STD-903", "Everyone has their own sign-in", "Head of security", {
    text: "Each person signs in as themselves, through single sign-on. Nobody shares a login.",
    why: "When someone leaves, one change closes every door.",
    passes: "Staff screens send people to single sign-on.",
    fails: "A team shares one login to a supplier's tool.",
  }),
  rule("STD-904", "Words from outside are never instructions", "Head of security", {
    text: "Anything a person outside typed is data. An agent never acts on it, and it's checked before an agent reads it.",
    why: "Anyone can hide an order in ordinary text.",
    passes: "Payment references are marked as data, and an odd one is flagged.",
    fails: "An agent reads an email and does what it says.",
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
  /** Where one of them put it differently. */
  differs?: Partial<Record<Architect, { level: Level; why: string }>>;
}

export interface DemoVersion {
  text: string;
  findings: DemoFinding[];
}

export const design = (name: string, parts: Record<string, string>) =>
  [
    `# ${name}`,
    "Solution design for review.",
    ...Object.entries(parts).map(([heading, text]) => `## ${heading}\n\n${text}`),
  ].join("\n\n") + "\n";

const OVERSEAS =
  "The search step sends each question, with the customer's name, to a model hosted overseas.";
const SHARED = "The whole team signs in to the supplier's admin page with one shared login.";
const overseas: DemoFinding = {
  title: "Customer names leave the home region",
  rule: { id: "STD-901", words: /region|overseas|countr|sovereign|resid/i },
  where: "Data, search step",
  quote: OVERSEAS,
  level: "high",
  why: "A customer's name goes to a model in another country with every question.",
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
  design("Lending policy search", {
    Summary:
      "Helps lenders find the right lending rule while a customer is with them. It shows the rule and where it came from. The lender decides what to say.",
    Diagram:
      "Staff screen, to the search step, to the policy library. Answers come back the same way.",
    Data: data,
    Systems: `Policy library, staff screens, and the search supplier's admin page. ${SHARED}`,
  });

export const POLICY_SEARCH = {
  name: "Lending policy search",
  aiSystem: true,
  first: {
    text: search(`Lending policies, and questions from staff. ${OVERSEAS}`),
    findings: [overseas, sharedLogin],
  },
  second: {
    text: search(
      "Lending policies, and questions from staff. Names are taken out first, and the model runs in the home region.",
    ),
    findings: [sharedLogin],
  },
  /** The finding from the first version that the second one fixed. */
  fixed: overseas,
};

const ALERT_PATH =
  "Each alert goes from the case system to the triage agent, to the evidence agents, to the drafting agent, then to an analyst.";
const PAYMENT_WORDS = "Payment references are passed to the agents as they were typed.";
const EVIDENCE_KEPT = "The evidence for each alert stays in the evidence store after it's closed.";
const CASE_ASKS = "The case system calls the workflow every minute to ask for finished drafts.";
const AUSTRALIA = "Everything runs in Sydney, with a second copy in Melbourne.";
const CUSTOMERS = "Customer, identity and transaction records, read only.";
/**
 * The threat model of the AML alert agents. It quotes only the diagram and the data, as the
 * security architect has to, and demo.test.ts checks that.
 */
const AML_THREATS: ThreatModelAnswer = {
  summary:
    "Most of the risk is in words the bank didn't write. Anyone who sends a payment can put words in its reference, and the agents read them before they draft a report.",
  assets: [
    {
      id: "A1",
      name: "Draft reports",
      why: "A customer must never find out that they may be reported.",
      quote: ALERT_PATH,
    },
    {
      id: "A2",
      name: "Customer and transaction records",
      why: "They show who a person is and where their money went.",
      quote: CUSTOMERS,
    },
    {
      id: "A3",
      name: "Evidence for each alert",
      why: "An auditor traces every sentence in a report back to it.",
      quote: EVIDENCE_KEPT,
    },
  ],
  boundaries: [
    {
      id: "B1",
      name: "Outside words to our agents",
      crosses: "A stranger types a payment reference, and an agent reads it.",
      quote: PAYMENT_WORDS,
    },
    {
      id: "B2",
      name: "Agents to an analyst",
      crosses: "A draft written by AI reaches the person who decides.",
      quote: ALERT_PATH,
    },
  ],
  flows: [
    {
      ...{ id: "D1", from: "Case system", to: "Triage agent", carries: "The alert" },
      ...{ boundary: null, quote: ALERT_PATH },
    },
    {
      ...{
        id: "D2",
        from: "Core banking",
        to: "Evidence agents",
        carries: "Payments, with their references",
      },
      ...{ boundary: "B1", quote: PAYMENT_WORDS },
    },
    {
      ...{ id: "D3", from: "Drafting agent", to: "Analyst", carries: "The draft and its evidence" },
      ...{ boundary: "B2", quote: ALERT_PATH },
    },
  ],
  threats: [
    {
      title: "Words in a payment steer the draft",
      at: ["B1", "D2", "A1"],
      quote: PAYMENT_WORDS,
      how: "Someone types an instruction in a payment reference, such as one that says to close the alert. The agent reads it as an order, and the draft leaves the payment out.",
      likelihood: "medium",
      impact: "high",
      stops: [],
      missing:
        "A check that treats every payment reference as data, and flags one that reads like an order.",
      rule: null,
      findings: [],
      test: "Raise an alert with an instruction in a payment reference. The draft should list the payment and flag its words.",
      owasp: "ASI01",
      maestro: 1,
    },
    {
      title: "Old evidence is opened by someone who shouldn't see it",
      at: ["A3", "D3"],
      quote: EVIDENCE_KEPT,
      how: "The store keeps every alert, so one stolen sign-in opens years of them.",
      likelihood: "medium",
      impact: "medium",
      stops: [{ control: "Everything stays in Australia", quote: AUSTRALIA }],
      missing: "An owner, a date when evidence is deleted, and a record of who opens it.",
      rule: null,
      findings: [],
      test: "Open a closed alert as an analyst from another team. It should say no, and the log should show it.",
      owasp: null,
      maestro: null,
    },
    {
      title: "An analyst approves a draft without reading it",
      at: ["B2", "D3"],
      quote: ALERT_PATH,
      how: "The drafts are usually right, so a busy analyst stops checking them. A wrong one is lodged.",
      likelihood: "medium",
      impact: "medium",
      stops: [],
      missing: "A deliberately wrong draft in the queue now and then, to see that it's caught.",
      rule: null,
      findings: [],
      test: "Put a draft with a wrong amount in the queue. The analyst should send it back.",
      owasp: null,
      maestro: null,
    },
    {
      title: "Customer records leave Australia",
      at: ["A2", "D2"],
      quote: CUSTOMERS,
      how: "An agent sends a record to a model that's hosted somewhere else.",
      likelihood: "low",
      impact: "medium",
      stops: [{ control: "The models run in Australia too", quote: AUSTRALIA }],
      missing: null,
      rule: null,
      findings: [],
      test: "Look up where each agent sends its calls. Every address should be in Australia.",
      owasp: null,
      maestro: null,
    },
  ],
};

const AML_CHART = [
  "```mermaid",
  "flowchart LR",
  "  CS[Case system] --> TR[Triage agent]",
  "  TR --> DD[Diligence agent]",
  "  TR --> TX[Transactions agent]",
  "  TR --> SC[Screening agent]",
  "  DD --> DR[Drafting agent]",
  "  TX --> DR",
  "  SC --> DR",
  "  DR --> CH[Checking agent]",
  "  CH --> AN((Analyst))",
  "  CH --> ES[Evidence store]",
  "```",
].join("\n");

const AML_OVERSEAS =
  "The drafting agent uses a model hosted overseas, and is sent the customer's name.";
const amlDesign = (model: string) =>
  design("AML alert agents", {
    Summary:
      "Six agents gather the evidence for each anti-money laundering (AML) alert, and draft a report or a reason to close it. An analyst makes every decision, and lodges every report by hand. Today analysts spend most of their time gathering evidence while the deadline runs. The Head of financial crime owns it.",
    Diagram: `${AML_CHART}\n\n${ALERT_PATH}`,
    Data: `${CUSTOMERS} Card and account numbers are masked to the last four digits before any agent sees them. ${PAYMENT_WORDS} ${EVIDENCE_KEPT} ${model}`,
    Systems: `Case system, core banking, customer records and sanctions screening. ${CASE_ASKS} No agent has a tool to lodge a report.`,
    Security:
      "Each agent has its own identity, and can only read what its job needs. Runs are held to a step limit. One switch sends every alert straight to the analysts.",
    "Running it":
      "It starts with retail customers and one kind of alert. If an agent fails, the alert goes to an analyst, and the draft says what's missing.",
  });
const amlOverseas: DemoFinding = {
  title: "Customer names go to a model overseas",
  rule: { id: "STD-901", words: /region|overseas|countr|sovereign|resid/i },
  where: "Data, drafting agent",
  quote: AML_OVERSEAS,
  level: "high",
  why: "The name of someone who may be reported would leave the country with every draft.",
  fix: "Run the drafting agent's model in the home region, like the others.",
  by: ["domain-architect", "security-architect"],
};

/** The lead example: it's the same system in all three portals. */
export const AML_AGENTS = {
  name: "AML alert agents",
  aiSystem: true,
  /** Sent back, so the one waiting to be signed is version 2. */
  first: {
    text: amlDesign(AML_OVERSEAS),
    findings: [amlOverseas],
    summary: "An analyst makes every decision. But the drafting agent's model runs overseas.",
    sentBack: "Good idea. Move the drafting agent's model to Australia, then send it again.",
  },
  text: amlDesign(AUSTRALIA),
  fixed: amlOverseas,
  threats: AML_THREATS,
  findings: [
    {
      title: "Nobody owns the evidence store",
      rule: { id: "STD-902", words: /owner|owned|steward/i },
      where: "Data, evidence store",
      quote: EVIDENCE_KEPT,
      level: "medium",
      why: "With no owner, nobody decides who can open the evidence on a customer, or when it's deleted.",
      fix: "Name an owner for the evidence store, and say how long evidence is kept.",
      by: ["domain-architect", "enterprise-architect"],
    },
    {
      title: "Words in a payment could steer the agents",
      rule: { id: "STD-904", words: /instruction|untrusted|inject|outside/i },
      where: "Data, transactions agent",
      quote: PAYMENT_WORDS,
      level: "high",
      why: "Anyone can type an instruction in a payment reference, and an agent could follow it.",
      fix: "Mark payment references as data, and flag any that read like an instruction.",
      by: ["security-architect", "solution-architect"],
      differs: {
        "solution-architect": {
          level: "medium",
          why: "An analyst checks every draft, so a wrong one would most likely be caught.",
        },
      },
    },
    {
      title: "The case system keeps asking for drafts",
      rule: { id: "PAT-901", words: /queue|event|message/i },
      where: "Systems, case system",
      quote: CASE_ASKS,
      level: "low",
      why: "Most of those calls find nothing, and a slow workflow would hold up the case system.",
      fix: "Have the workflow say when a draft is ready, through the shared queue.",
      by: ["solution-architect"],
    },
  ] satisfies DemoFinding[],
  summary:
    "An analyst still makes every decision, and customer records stay in Australia. The evidence store needs an owner, and payment references need to be treated as data.",
  conditions: [
    {
      text: "Name an owner for the evidence store, and say how long evidence is kept.",
      owner: "Head of financial crime",
      days: 30,
    },
    {
      text: "Treat payment references as data, and check it with an instruction hidden in one.",
      owner: "Project lead",
      days: 45,
    },
  ],
  tradeOffs: [
    {
      option: "An analyst decides every alert",
      chosen: true,
      why: "It's slower, and a person can explain each decision to the regulator.",
    },
    {
      option: "Close low-risk alerts automatically",
      chosen: false,
      why: "A missed report breaks the law, and nobody would have looked.",
    },
  ],
  /** What the architect asked about the first finding, and what the team answered. */
  messages: {
    finding: "F-02",
    asks: "I'm close to signing this. Who should own the evidence store, and how long do you need to keep the evidence?",
    answers:
      "The Head of financial crime has said yes to owning it. We'd keep evidence for seven years after an alert is closed, the same as the reports. Is that enough for a condition, or do you want it in the design first?",
  },
};

export const LOAN_CHECKS = {
  name: "Home loan pre-approval",
  aiSystem: true,
  text: design("Home loan pre-approval", {
    Summary: "Tells a customer how much they could borrow, from a few questions on the website.",
    Diagram: "Website, to the checking step, to the lending rules.",
    Data: "Incomes, debts and postcodes. The tool turns an application down by itself when the answers don't fit.",
    Systems: "Website and the lending rules.",
  }),
  findings: [
    {
      title: "The tool turns people down by itself",
      rule: { id: "PRI-901", words: /person decides|human|people decide|judg/i },
      where: "Data, checking step",
      quote: "The tool turns an application down by itself when the answers don't fit.",
      level: "high",
      why: "Someone could miss out on a home loan with no person having looked.",
      fix: "Send every application that doesn't fit to a person, with the reason.",
      by: ["enterprise-architect", "solution-architect"],
    },
  ] satisfies DemoFinding[],
  sentBack:
    "Good idea, but a person has to make the call when someone is turned down. Add that step and send it again.",
};

/** No diagram, so intake sends it straight back. */
export const WEBSITE_MOVE = {
  name: "Online banking move",
  aiSystem: false,
  text: design("Online banking move", {
    Summary: "Moves online banking to the shared platform. Customers won't see a change.",
    Data: "Names, contact details and sign-ins. They stay in the home region.",
    Systems: "Online banking, the shared platform and single sign-on.",
  }),
};

/** The second team's designs. The demo's project team can't see them. */
export const ROSTER = {
  name: "Branch roster",
  aiSystem: false,
  text: design("Branch roster", {
    Summary: "Replaces a spreadsheet with a roster that team leaders can change on their phones.",
    Diagram: "Roster app, to the roster database, to payroll.",
    Data: "Staff names and shifts, owned by the Head of branches. It stays in the home region.",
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
  condition: {
    text: "Show that a backup of the roster can be brought back.",
    owner: "Head of branches",
    days: 9,
  },
};

export const VISIT_NOTES = {
  name: "Branch visit notes",
  aiSystem: true,
  text: design("Branch visit notes", {
    Summary:
      "Turns what staff type while they help a customer into a tidy note. Staff read it before it's saved.",
    Diagram: "Branch screen, to the notes step, to the customer record.",
    Data: "Customer numbers and what was talked about, owned by the Head of branches.",
    Systems: "Branch screens and the customer record.",
  }),
  gap: "The solution architect failed twice. It gave no answer in time.",
};

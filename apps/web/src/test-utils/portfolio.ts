// A made-up portfolio and its plan, for the page's tests.
import type { Portfolio, PortfolioPlan, PortfolioSystem } from "../api";

export const system = (code: string, over: Partial<PortfolioSystem> = {}): PortfolioSystem => ({
  code,
  name: `The ${code} system`,
  owner: "Head of claims",
  lifecycle: "in use",
  runsOn: "Own servers",
  yearlyCost: 80_000,
  endOfLife: "2099-06-30",
  about: `Does the ${code} work.`,
  design: null,
  listed: true,
  gaps: [],
  ending: false,
  ...over,
});

const SYSTEMS = [
  system("CLM"),
  system("OLD", { endOfLife: "2020-01-31", ending: true }),
  system("PAY", { owner: null, yearlyCost: null, gaps: ["owner", "yearlyCost"] }),
];

const planners = (status: "waiting" | "running" | "done"): PortfolioPlan["planners"] =>
  [
    [
      "portfolio-planner",
      "Portfolio planner",
      "Checks owners, double-ups, old technology and costs.",
    ],
    ["lead-planner", "Lead planner", "Writes the plan."],
  ].map(([name = "", title = "", does = ""], i) => ({
    step: `${name}-${String(i)}`,
    name,
    title,
    does,
    ref: `${name}@1.0.0`,
    status,
    problem: null,
  }));

export const plan = (over: Partial<PortfolioPlan> = {}): PortfolioPlan => ({
  id: "PP-0002",
  status: "draft",
  waiting: null,
  rules: { source: "demo/rules", version: 2 },
  systems: SYSTEMS,
  planners: planners("done"),
  gaps: [],
  draft: {
    summary: "Replace the old system, then change payments.",
    openPoints: [
      { kind: "gap", text: "No owner: The PAY system (PAY).", systems: ["PAY"] },
      { kind: "clash", text: "Both change the same team.", systems: ["OLD", "PAY"] },
    ],
    results: [
      { system: "CLM", result: "keep", replacedBy: null, why: "Nothing calls for a change." },
      { system: "OLD", result: "replace", replacedBy: "CLM", why: "Its support has ended." },
      { system: "PAY", result: "improve", replacedBy: null, why: "It waits for the old one." },
    ],
    roadmap: [
      {
        id: "R-01",
        title: "Move the old work to claims",
        change: "replace",
        systems: ["OLD"],
        owners: ["Head of claims"],
        by: "2020-01-31",
        waitsFor: [],
        why: "Its support has ended.",
      },
      {
        id: "R-02",
        title: "Send payments by queue",
        change: "improve",
        systems: ["PAY"],
        owners: [],
        by: null,
        waitsFor: ["R-01"],
        why: "It needs the old one gone.",
      },
    ],
    findings: [
      {
        id: "P-01",
        kind: "end-of-life",
        level: "high",
        title: "The old system has no support",
        systems: ["OLD"],
        rule: null,
        evidence: [{ system: "OLD", quote: "end of life: 2020-01-31" }],
        why: "Faults stay.",
        fix: "Move its work to claims.",
        raisedBy: "portfolio-planner@1.0.0",
      },
    ],
    costs: {
      now: { known: 160_000, missing: ["PAY"] },
      after: { known: 80_000, missing: ["PAY"] },
      options: [
        {
          title: "Stop OLD",
          stops: ["OLD"],
          why: "Unused.",
          saves: { known: 80_000, missing: [] },
        },
      ],
    },
  },
  askedBy: "Alex",
  askedAt: "2026-12-01T01:00:00.000Z",
  decided: null,
  replaces: null,
  replacedBy: null,
  ...over,
});

/** A plan the planners are still on. */
export const running = (): PortfolioPlan =>
  plan({ status: "running", draft: null, planners: planners("running") });

export const signed = (over: Partial<PortfolioPlan> = {}): PortfolioPlan =>
  plan({
    status: "signed",
    decided: {
      by: "Alex",
      at: "2026-12-02T01:00:00.000Z",
      reasons: "The old one can't wait.",
    },
    ...over,
  });

export const portfolio = (over: Partial<Portfolio> = {}): Portfolio => ({
  rules: { source: "demo/rules", version: 2 },
  systems: SYSTEMS,
  problems: [],
  plans: [
    {
      id: "PP-0002",
      status: "draft",
      askedAt: "2026-12-01T01:00:00.000Z",
      decidedBy: null,
      decidedAt: null,
    },
  ],
  notNow: null,
  ...over,
});

import type { Feature, Group } from "./features.ts";

// Every agent, in the order its job comes up. Each one does one job, and the person at that step
// decides. The Agents page and Features both read this list. To add an agent, put its folder in
// agents/ and add it here. A test checks that the two agree.

export interface Job {
  /** Its folder's name, and what every record calls it. */
  name: string;
  does: string;
  phase: Exclude<Group, "ai-and-testing">;
  /** Who uses what it hands over, and where. */
  helps: string;
  /** What has to be on for it to run. */
  feature: Feature;
}

const DESIGN = { phase: "design", feature: "architecture-team" } as const;
const REVIEW = { ...DESIGN, helps: "The reviewer, on each design" } as const;
const WRITING = { ...DESIGN, helps: "The solution architect, in the design editor" } as const;
const BUILDS = {
  phase: "build",
  feature: "software-factory",
  helps: "The delivery lead, building a signed design",
} as const;
const GO_LIVE = {
  phase: "transition",
  feature: "assurance-team",
  helps: "The reviewer, before go-live",
} as const;
const PLAN = {
  phase: "operate",
  feature: "portfolio-team",
  helps: "The reviewer, on the portfolio plan",
} as const;

export const JOBS: readonly Job[] = [
  {
    name: "request-helper",
    does: "Turns what someone asks for into a clear request.",
    helps: "The requester, on a new request",
    phase: "initiate",
    feature: "requests",
  },
  {
    name: "request-adviser",
    does: "Suggests an answer to a request, and why.",
    helps: "The sponsor, on each request",
    phase: "initiate",
    feature: "requests",
  },
  {
    name: "case-writer",
    does: "Drafts the business case from the request.",
    helps: "The analyst or sponsor, on the business case",
    phase: "business-case",
    feature: "requests",
  },
  { name: "design-writer", does: "Writes the sections a design is missing.", ...WRITING },
  { name: "document-sorter", does: "Sorts an existing document into the template.", ...WRITING },
  { name: "section-rewriter", does: "Puts their own words into one section.", ...WRITING },
  { name: "diagram-redrawer", does: "Redraws a picture as a diagram they can edit.", ...WRITING },
  { name: "finding-answerer", does: "Writes the change that would settle a finding.", ...WRITING },
  {
    name: "design-checker",
    does: "Says what the reviewers may raise.",
    ...WRITING,
    feature: "private-check",
  },
  { name: "enterprise-architect", does: "Goals, principles and what already exists.", ...REVIEW },
  {
    name: "domain-architect",
    does: "Business, data, application and technology standards.",
    ...REVIEW,
  },
  {
    name: "solution-architect",
    does: "Requirements, trade-offs and cost. It checks a fast lane design by itself.",
    ...REVIEW,
  },
  { name: "security-architect", does: "Trust boundaries, threats and controls.", ...REVIEW },
  { name: "chief-architect", does: "Joins the answers into one draft decision.", ...REVIEW },
  {
    name: "threat-analyst",
    does: "Writes the full threat model.",
    helps: "The security reviewer, on each design",
    phase: "design",
    feature: "threat-models",
  },
  { name: "planner", does: "Turns a signed design into issues to build.", ...BUILDS },
  { name: "builder", does: "Writes the code. No other agent does.", ...BUILDS },
  {
    name: "verifier",
    does: "Writes the tests, without seeing the builder's code first.",
    ...BUILDS,
  },
  {
    name: "gatekeeper",
    does: "Reviews each change for security, after the scanners. It can stop one, and never approves one.",
    ...BUILDS,
  },
  {
    name: "test-analyst",
    does: "Runs the tests, and runs them again after each fix.",
    ...GO_LIVE,
  },
  {
    name: "lead-analyst",
    does: "Plans the tests, suggests the fixes and drafts the go-live decision.",
    ...GO_LIVE,
  },
  { name: "portfolio-planner", does: "Owners, double-ups, old technology and costs.", ...PLAN },
  { name: "lead-planner", does: "Puts the changes in order and writes the plan.", ...PLAN },
  {
    name: "desk-assistant",
    does: "Answers questions, with its sources.",
    helps: "Everyone, on every page",
    phase: "every-phase",
    feature: "ask-the-desk",
  },
];

/** What to know before switching one of these on. */
export const NOTES: Partial<Record<Feature, string>> = {
  "portfolio-team":
    "The enterprise reviewer then checks each new design against your list of systems. Its evaluation didn't use the list, and the planners don't always give the same plan twice.",
};

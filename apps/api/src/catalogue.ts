import type { Feature } from "./features.ts";

// The three teams, what each agent does, and each one's switch. The wording is the
// mock-up's.

export interface Team {
  id: string;
  name: string;
  does: string;
  /** Its switch. At least one of the three stays on. */
  feature: Extract<Feature, `${string}-team`>;
  /** What to know before switching it on. */
  note: string | null;
  /** `planned`: it has a place in the team, and no code yet. */
  agents: readonly { name: string; does: string; planned?: true }[];
}

export const TEAMS: readonly Team[] = [
  {
    id: "architecture-team",
    name: "Architecture Team",
    does: "Reviews designs against enterprise standards.",
    feature: "architecture-team",
    note: null,
    agents: [
      { name: "Enterprise reviewer", does: "Goals, principles and what already exists." },
      { name: "Domain reviewer", does: "Business, data, application and technology standards." },
      { name: "Solution reviewer", does: "Requirements, trade-offs and cost." },
      { name: "Security reviewer", does: "Threat modelling, trust boundaries and controls." },
      { name: "Chief reviewer", does: "Joins the four answers into one draft decision." },
    ],
  },
  {
    id: "assurance-team",
    name: "Assurance Team",
    does: "Checks what was built is ready to go live.",
    feature: "assurance-team",
    note: null,
    agents: [
      {
        name: "Lead analyst",
        does: "Compares the build with the design.",
      },
      {
        name: "Test analyst",
        does: "Tests for the threats in the design.",
      },
      { name: "Remediation analyst", does: "Works out a fix for each confirmed finding." },
      { name: "Compliance analyst", does: "Matches each finding to the controls it affects." },
      { name: "Risk analyst", does: "Checks the third-party suppliers." },
    ],
  },
  {
    id: "portfolio-team",
    name: "Portfolio Team",
    does: "Plans the enterprise and its future state.",
    feature: "portfolio-team",
    note: "The enterprise reviewer then checks each new design against your list of systems. Its evaluation didn't use the list, and the planners haven't been evaluated yet.",
    agents: [
      { name: "Lead planner", does: "Joins the answers into one draft plan." },
      { name: "Application planner", does: "Every application, its owner and any double-ups." },
      { name: "Technology planner", does: "Technical debt and what is reaching end of life." },
      { name: "Cost planner", does: "What each system costs to run and change." },
      { name: "Roadmap planner", does: "The order of change across projects." },
    ],
  },
];

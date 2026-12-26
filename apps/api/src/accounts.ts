import type { Feature } from "./features.ts";

const REVIEWS = ["architecture-team", "assurance-team"] as const;

/**
 * The demo's people, each with the work they do. The sign-in page offers one for each role on
 * offer, and the first is for trying every role at once. Someone with `needs` isn't offered while
 * all of those features are off, because there'd be nothing for them to do.
 */
export const TEST_ACCOUNTS: readonly {
  key: string;
  label: string;
  personId: string;
  needs?: readonly Feature[];
}[] = [
  { key: "demo-user", label: "Every role", personId: "p-casey" },
  { key: "requester", label: "AML analyst", personId: "p-maeve", needs: ["requests"] },
  { key: "sponsor", label: "Head of financial crime", personId: "p-ruth", needs: ["requests"] },
  {
    key: "analyst",
    label: "Analyst",
    personId: "p-bridget",
    needs: ["analyst"],
  },
  { key: "project-team", label: "Solution architect", personId: "p-tom", needs: REVIEWS },
  {
    ...{ key: "named-architect", label: "Enterprise security architect", personId: "p-alex" },
    needs: [...REVIEWS, "portfolio-team"],
  },
  {
    ...{ key: "chief-architect", label: "Enterprise architect", personId: "p-grace" },
    needs: [...REVIEWS, "portfolio-team"],
  },
  { key: "administrator", label: "Application admin", personId: "p-jordan" },
];

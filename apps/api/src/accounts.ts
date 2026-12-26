/**
 * The demo's people, each with the work they do. The sign-in page offers one for each role on
 * offer, and the first is for trying every role at once.
 */
export const TEST_ACCOUNTS: readonly { key: string; label: string; personId: string }[] = [
  { key: "demo-user", label: "Every role", personId: "p-casey" },
  { key: "business-user", label: "AML analyst", personId: "p-maeve" },
  { key: "sponsor", label: "Head of financial crime", personId: "p-ruth" },
  { key: "project-team", label: "Solution architect", personId: "p-tom" },
  { key: "named-architect", label: "Enterprise security architect", personId: "p-alex" },
  { key: "chief-architect", label: "Enterprise architect", personId: "p-grace" },
  { key: "administrator", label: "Application admin", personId: "p-jordan" },
];

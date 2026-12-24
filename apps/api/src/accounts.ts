/**
 * The demo's people, each with the work they do. The sign-in page offers one for each role on
 * offer. The
 * others are for trying one role by itself, or every role at once.
 */
export const TEST_ACCOUNTS: readonly { key: string; label: string; personId: string }[] = [
  { key: "demo-user", label: "Every role", personId: "p-casey" },
  { key: "project-team", label: "Solution architect", personId: "p-tom" },
  { key: "reviewer", label: "Design reviewer", personId: "p-noah" },
  { key: "named-architect", label: "Lead architect", personId: "p-alex" },
  { key: "rules-owner", label: "Rules owner", personId: "p-mei" },
  { key: "risk-audit", label: "Risk and audit", personId: "p-sam" },
  { key: "chief-architect", label: "Chief architect", personId: "p-grace" },
  { key: "administrator", label: "Platform admin", personId: "p-jordan" },
  { key: "operator", label: "AI and security engineer", personId: "p-omar" },
];

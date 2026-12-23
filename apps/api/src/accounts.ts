/** The demo's sign-in list: one for each role, so anyone trying it can see what each can do. */
export const TEST_ACCOUNTS: readonly { key: string; label: string; personId: string }[] = [
  // One click, and every page is there to try.
  { key: "demo-user", label: "Demo user", personId: "p-casey" },
  { key: "project-team", label: "Project team", personId: "p-tom" },
  { key: "named-architect", label: "Named architect", personId: "p-alex" },
  { key: "rules-owner", label: "Rules owner", personId: "p-mei" },
  { key: "risk-audit", label: "Risk and audit", personId: "p-sam" },
  { key: "administrator", label: "Administrator", personId: "p-jordan" },
];

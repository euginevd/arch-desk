import type { Audience } from "./audiences.ts";
import type { Feature } from "./catalogue.ts";

// People, organisations and the demo accounts. The people and organisations live in the
// database (see seed.ts for the demo ones); this file holds their shapes and the demo sign-in list.
export type OrgRole = "customer_admin" | "customer_member";

export interface Org {
  id: string;
  name: string;
  features: readonly Feature[];
}

export interface Membership {
  orgId: string;
  orgName: string;
  role: OrgRole;
}

export interface Person {
  id: string;
  name: string;
  email: string;
  /** True only for ArcVault's architect, who works across every customer from the desk. */
  architect: boolean;
  /** The organisations a customer belongs to, with a role in each. */
  memberships: readonly Membership[];
}

export interface TestAccount {
  key: string;
  label: string;
  personId: string;
}

const ACCOUNTS: Record<Audience["id"], readonly TestAccount[]> = {
  app: [
    { key: "customer-admin", label: "Customer admin", personId: "p-priya" },
    { key: "customer-member", label: "Customer member", personId: "p-tom" },
  ],
  // One for each role, so anyone trying the demo can see what each can do.
  work: [
    { key: "project-team", label: "Project team", personId: "p-tom" },
    { key: "named-architect", label: "Named architect", personId: "p-alex" },
    { key: "rules-owner", label: "Rules owner", personId: "p-mei" },
    { key: "risk-audit", label: "Risk and audit", personId: "p-sam" },
    { key: "administrator", label: "Administrator", personId: "p-jordan" },
  ],
  desk: [{ key: "architect", label: "Architect", personId: "p-alex" }],
};

export function testAccounts(audience: Audience): readonly TestAccount[] {
  return ACCOUNTS[audience.id];
}

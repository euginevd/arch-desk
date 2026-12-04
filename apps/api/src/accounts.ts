import type { Audience } from "./audiences.js";
import type { Feature } from "./catalogue.js";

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
  desk: [{ key: "architect", label: "Architect", personId: "p-alex" }],
};

export function testAccounts(audience: Audience): readonly TestAccount[] {
  return ACCOUNTS[audience.id];
}

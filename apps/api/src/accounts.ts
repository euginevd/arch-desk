import type { Audience } from "./audiences.js";

// The demo organisations and accounts for local sign-in. Synthetic people at fictional
// organisations; the database replaces these lists when it lands.
export type OrgRole = "customer_admin" | "customer_member";

/** A module or page a customer has switched on. The nav and the API both read these. */
export const FEATURES = ["ai-security-review", "essential-eight", "trust-page"] as const;
export type Feature = (typeof FEATURES)[number];

export interface Org {
  id: string;
  name: string;
  /** What the organisation starts with. The architect switches these on and off in the desk. */
  features: readonly Feature[];
}

export interface Membership {
  orgId: string;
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
  person: Person;
}

export const ORGS: readonly Org[] = [
  { id: "health-assist", name: "Health Assist (sample)", features: ["ai-security-review"] },
  {
    id: "bank-assist",
    name: "Bank Assist (sample)",
    features: ["ai-security-review", "trust-page"],
  },
];

export function findOrg(id: string): Org | undefined {
  return ORGS.find((org) => org.id === id);
}

const ACCOUNTS: Record<Audience["id"], readonly TestAccount[]> = {
  app: [
    {
      key: "customer-admin",
      label: "Customer admin",
      person: {
        id: "p-priya",
        name: "Priya Natarajan",
        email: "priya@health-assist.example",
        architect: false,
        memberships: [
          { orgId: "health-assist", role: "customer_admin" },
          { orgId: "bank-assist", role: "customer_member" },
        ],
      },
    },
    {
      key: "customer-member",
      label: "Customer member",
      person: {
        id: "p-tom",
        name: "Tom Walsh",
        email: "tom@health-assist.example",
        architect: false,
        memberships: [{ orgId: "health-assist", role: "customer_member" }],
      },
    },
  ],
  desk: [
    {
      key: "architect",
      label: "Architect",
      person: {
        id: "p-alex",
        name: "Alex Reid",
        email: "alex@arcvault.example",
        architect: true,
        memberships: [],
      },
    },
  ],
};

export function testAccounts(audience: Audience): readonly TestAccount[] {
  return ACCOUNTS[audience.id];
}

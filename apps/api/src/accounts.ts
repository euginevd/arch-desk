import type { Audience, Role } from "./audiences.js";

// The demo accounts for local sign-in. Synthetic people at a fictional organisation; the
// database replaces this list when it lands.
export interface Org {
  id: string;
  name: string;
}

export interface Person {
  id: string;
  name: string;
  email: string;
  role: Role;
  /** The organisation a customer belongs to. The architect sees every customer, so has none. */
  org: Org | null;
}

export interface TestAccount {
  key: string;
  label: string;
  person: Person;
}

export const DEMO_ORG: Org = { id: "health-assist", name: "Health Assist (sample)" };

const ACCOUNTS: Record<Audience["id"], readonly TestAccount[]> = {
  app: [
    {
      key: "customer-admin",
      label: "Customer admin",
      person: {
        id: "p-priya",
        name: "Priya Natarajan",
        email: "priya@health-assist.example",
        role: "customer_admin",
        org: DEMO_ORG,
      },
    },
    {
      key: "customer-member",
      label: "Customer member",
      person: {
        id: "p-tom",
        name: "Tom Walsh",
        email: "tom@health-assist.example",
        role: "customer_member",
        org: DEMO_ORG,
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
        role: "architect",
        org: null,
      },
    },
  ],
};

export function testAccounts(audience: Audience): readonly TestAccount[] {
  return ACCOUNTS[audience.id];
}

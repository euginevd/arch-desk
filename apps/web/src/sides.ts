import type { OrgRole, Side } from "./api";

// What each side's sign-in page says. The customer console signs in through the customer
// identity service; the architect signs in with ArcVault's own Entra ID tenant.
export interface SideCopy {
  host: string;
  eyebrow: string;
  title: string;
  lede: string;
}

export const SIDES: Record<Side, SideCopy> = {
  app: {
    host: "app.arcvault.com.au",
    eyebrow: "For customers",
    title: "Sign in to your organisation",
    lede: "Your reviews, actions and evidence, and the architect's sign-off on each decision.",
  },
  desk: {
    host: "desk.arcvault.com.au",
    eyebrow: "For the architect",
    title: "Architect sign-in",
    lede: "Every customer, the agents' drafts, flags and sign-off.",
  },
};

export const ROLE_LABELS: Record<OrgRole, string> = {
  customer_admin: "Customer admin",
  customer_member: "Customer member",
};

/** /desk and anything under it is the architect's side; everything else is the customer's. */
export function sideFor(pathname: string): Side {
  return pathname === "/desk" || pathname.startsWith("/desk/") ? "desk" : "app";
}

// The demo accounts show in a development build, or a local image built with
// VITE_LOCAL_SIGN_IN=true. The API refuses them anywhere but local too.
export const LOCAL_SIGN_IN = import.meta.env.DEV || import.meta.env.VITE_LOCAL_SIGN_IN === "true";

export const PROJECT_URL = import.meta.env.VITE_PROJECT_URL ?? "http://localhost:5172/";

/** The modules a customer can have switched on, in the words the desk and console use. */
export const FEATURE_LABELS: Record<string, string> = {
  "ai-security-review": "AI security review",
  "essential-eight": "Essential Eight",
  "trust-page": "Trust page",
};

export const featureLabel = (feature: string): string => FEATURE_LABELS[feature] ?? feature;

import { act, render } from "@testing-library/react";
import { vi } from "vitest";
import { allowed, type Role, ROLE_WORDS } from "../../../api/src/roles";
import { FEATURES } from "../../../api/src/features";
import type { Api, Me } from "../api";
import { Workspace } from "../components/Workspace";
import { useRoute } from "../route";

const NAMES: Record<Role, string> = {
  requester: "Maeve",
  sponsor: "Ruth",
  analyst: "Bridget",
  project_manager: "Petra",
  project_team: "Sam",
  named_architect: "Alex",
  delivery_lead: "Ravi",
  lead_reviewer: "Grace",
  administrator: "Jordan",
};

/** Someone with this role. What they can do comes from the server's own list. */
export function someone(role: Role, over: Partial<Me> = {}): Me {
  const name = NAMES[role];
  return {
    name,
    email: `${name.split(" ")[0]?.toLowerCase() ?? ""}@financialgroup.example`,
    workspace: "Financial Group",
    job: ROLE_WORDS[role].name,
    logo: null,
    roles: [role],
    specialties: role === "named_architect" ? ["security"] : [],
    teams: role === "project_team" ? [{ id: "claims", name: "Claims" }] : [],
    // Everything but the team a new workspace starts without.
    features: FEATURES.filter(
      (each) => !["software-factory", "portfolio-team", "tests-on-plan"].includes(each),
    ),
    featuresPage: true,
    can: allowed([role]),
    workLogin: false,
    emails: true,
    ...over,
  };
}

/** Someone with the first role's name, and all of these roles. */
export const holding = (first: Role, ...rest: Role[]): Me =>
  someone(first, { roles: [first, ...rest], can: allowed([first, ...rest]) });

/** Sets the address before the app opens. */
export function at(path: string): void {
  window.history.replaceState(null, "", `/#/${path}`);
}

/** What the address bar shows after the site: /reviewer#/designs. */
export const address = (): string => window.location.pathname + window.location.hash;

/** Follows a link once it's open. */
export function go(path: string): void {
  act(() => {
    at(path);
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  });
}

type Fakes = { [Area in keyof Api]?: Partial<Api[Area]> };

const loading = () => new Promise<never>(() => undefined);

/**
 * Opens the app as this person, on the address set with `at`. A page with no fake stays loading, for
 * tests about something else. Any other call with no fake fails.
 */
export function openApp(me: Me, fakes: Fakes = {}) {
  const onMe = vi.fn();
  const onSignedOut = vi.fn();
  const session = { testAccounts: () => Promise.resolve([]), me: () => Promise.resolve(me) };
  const desk = { start: () => Promise.resolve({ asking: { open: true, says: null }, past: [] }) };
  const api = {
    testing: { board: loading, page: loading },
    models: {},
    gate: { get: loading, markings: loading },
    redTeam: { get: loading },
    home: { get: loading },
    messages: { list: loading },
    requests: { list: loading, open: loading, sponsors: loading },
    templates: { list: loading },
    designs: { list: loading },
    review: { open: loading },
    pictures: { list: loading },
    portfolio: { get: loading, plan: loading },
    decisions: {
      list: loading,
      signed: loading,
      filters: loading,
      exceptions: loading,
      conditions: loading,
      conditionsOf: loading,
      owners: loading,
      trail: loading,
      progress: loading,
    },
    rules: { standards: loading, pages: loading, rule: loading, setUp: loading },
    ...fakes,
    ...(fakes.messages && {
      messages: { unread: loading, read: loading, ...fakes.messages },
    }),
    ...(fakes.review && {
      review: {
        changes: () => Promise.resolve({ since: null, changes: [] }),
        messages: () => Promise.resolve([]),
        comments: () => Promise.resolve([]),
        readMessages: loading,
        readComments: loading,
        brief: loading,
        ...fakes.review,
      },
    }),
    agents: { groups: loading, comparison: loading, ...fakes.agents },
    settings: {
      ...{ emails: loading, aiInventory: loading },
      ...{ retention: loading, security: loading, audit: loading, auditFilters: loading },
      ...fakes.settings,
    },
    drafts: { list: loading, asks: loading, open: loading, ...fakes.drafts },
    desk: { ...desk, ...fakes.desk },
    session: { ...session, ...fakes.session },
  } as unknown as Api;
  function Open() {
    return <Workspace api={api} me={me} route={useRoute()} onMe={onMe} onSignedOut={onSignedOut} />;
  }
  return { ...render(<Open />), onMe, onSignedOut };
}

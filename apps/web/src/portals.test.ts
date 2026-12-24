import { expect, it } from "vitest";
import { ROLES } from "../../api/src/roles";
import { TEST_ACCOUNTS } from "../../api/src/accounts";
import { pageFor } from "./menu";
import { PORTAL_IDS, portalAt, PORTALS, portalsOf } from "./portals";
import { someone } from "./test-utils/open";

it.each([
  ["requester", "Requester portal"],
  ["home", "Reviewer portal"],
  ["designs", "Reviewer portal"],
  ["overview", "Admin portal"],
])("%s opens the %s", (page, name) => {
  expect(PORTALS[portalAt(page)].name).toBe(name);
});

it("gives every role one portal", () => {
  expect(ROLES.map((role) => [role, portalsOf(someone(role))])).toEqual([
    ["project_team", ["requester"]],
    ["reviewer", ["architect"]],
    ["named_architect", ["architect"]],
    ["chief_architect", ["admin"]],
    ["administrator", ["admin"]],
    ["operator", ["admin"]],
    ["rules_owner", ["admin"]],
    ["risk_audit", ["admin"]],
  ]);
});

it("lists the portals of someone with every role in the same order as the sign-in pages", () => {
  expect(portalsOf(someone("administrator", { roles: [...ROLES] }))).toEqual(PORTAL_IDS);
});

it("offers demo people the server has, who can open that portal's first page", () => {
  const people = {
    "project-team": "project_team",
    "named-architect": "named_architect",
    reviewer: "reviewer",
    "chief-architect": "chief_architect",
    administrator: "administrator",
    operator: "operator",
  } as const;
  for (const id of PORTAL_IDS) {
    const { demo, page } = PORTALS[id];
    expect(demo).toHaveLength(id === "admin" ? 3 : 1);
    for (const key of demo) {
      expect(TEST_ACCOUNTS.map((account) => account.key)).toContain(key);
      const me = someone(people[key]);
      expect(portalsOf(me)).toEqual([id]);
      // An architect's first page there is Governance's Overview.
      const first = key === "chief-architect" ? "governance" : page;
      expect(pageFor(first, me)?.portals).toEqual([id]);
    }
  }
});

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

it("gives each role its portal", () => {
  expect(ROLES.map((role) => [role, portalsOf(someone(role))])).toEqual([
    ["project_team", ["requester"]],
    ["reviewer", ["architect"]],
    ["named_architect", ["architect"]],
    ["lead_reviewer", ["architect"]],
    ["administrator", ["admin"]],
    // The old roles. A rules owner has the connection the rules come from too.
    ["chief_architect", ["architect"]],
    ["operator", ["admin"]],
    ["rules_owner", ["architect", "admin"]],
    ["risk_audit", ["architect"]],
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
    "chief-architect": "lead_reviewer",
    administrator: "administrator",
  } as const;
  for (const id of PORTAL_IDS) {
    const { demo, page } = PORTALS[id];
    expect(demo).toHaveLength(id === "architect" ? 2 : 1);
    for (const key of demo) {
      expect(TEST_ACCOUNTS.map((account) => account.key)).toContain(key);
      const me = someone(people[key]);
      expect(portalsOf(me)).toEqual([id]);
      expect(pageFor(page, me)?.portals).toEqual([id]);
    }
  }
});

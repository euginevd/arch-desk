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
    ["requester", ["requester"]],
    ["sponsor", ["requester"]],
    ["analyst", ["requester"]],
    ["project_manager", ["requester"]],
    ["project_team", ["requester"]],
    ["delivery_lead", ["requester"]],
    ["named_architect", ["architect"]],
    ["lead_reviewer", ["architect"]],
    ["administrator", ["admin"]],
  ]);
});

it("lists the portals of someone with every role in the same order as the sign-in pages", () => {
  expect(portalsOf(someone("administrator", { roles: [...ROLES] }))).toEqual(PORTAL_IDS);
});

it("offers demo people the server has, who can open that portal's first page", () => {
  const people = {
    requester: "requester",
    sponsor: "sponsor",
    analyst: "analyst",
    "project-manager": "project_manager",
    "project-team": "project_team",
    "named-architect": "named_architect",
    "delivery-lead": "delivery_lead",
    "chief-architect": "lead_reviewer",
    administrator: "administrator",
  } as const;
  for (const id of PORTAL_IDS) {
    const { demo, page } = PORTALS[id];
    expect(demo).toHaveLength({ requester: 6, architect: 2, admin: 1 }[id]);
    for (const key of demo) {
      expect(TEST_ACCOUNTS.map((account) => account.key)).toContain(key);
      const me = someone(people[key]);
      expect(portalsOf(me)).toEqual([id]);
      expect(pageFor(page, me)?.portals).toEqual([id]);
    }
  }
});

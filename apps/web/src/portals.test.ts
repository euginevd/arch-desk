import { expect, it } from "vitest";
import { portalAt, PORTALS } from "./portals";

it.each([
  ["requester", "Requester portal"],
  ["home", "Architect portal"],
  ["designs", "Architect portal"],
  ["overview", "Admin portal"],
])("%s opens the %s", (page, name) => {
  expect(PORTALS[portalAt(page)].name).toBe(name);
});

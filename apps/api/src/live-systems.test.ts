import { expect, it } from "vitest";
import { DEMO_CAPABILITIES, demoSystems } from "./demo-portfolio-data.ts";
import { capabilitiesIn } from "./live-systems.ts";

it("pins each system to what it's for, from the page's own table", () => {
  const map = capabilitiesIn(
    `Some words first.\n\n${DEMO_CAPABILITIES.text}\n\nMore words.`,
    demoSystems(),
  );
  expect(map).toHaveLength(6);
  expect(map[0]).toEqual({
    ...{ name: "Accounts", company: null, current: "Steady", target: "Strong" },
    systems: [
      { name: "Core banking", code: "COR" },
      { name: "Banking app", code: "APP" },
    ],
  });
  expect(capabilitiesIn("No table here.", demoSystems())).toEqual([]);
});

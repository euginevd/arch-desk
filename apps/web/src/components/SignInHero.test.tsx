import { expect, it } from "vitest";
import { teamFor } from "./SignInHero";

it.each([
  ["home", "Architecture Team"],
  ["designs", "Architecture Team"],
  ["testing", "Assurance Team"],
  ["portfolio", "Portfolio Team"],
])("%s opens with the %s", (page, name) => {
  expect(teamFor(page).name).toBe(name);
});

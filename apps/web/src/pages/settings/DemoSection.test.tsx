import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { at, openApp, someone } from "../../test-utils/open";

const JORDAN = someone("administrator");

it("resets the demo once the word is typed", async () => {
  at("settings/demo");
  const resetDemo = vi.fn(() => Promise.resolve());
  openApp({ ...JORDAN, resets: true }, { settings: { resetDemo } });
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: "Reset the demo" }));
  const go = screen.getByRole("button", { name: "Reset everything" });
  expect(go).toBeDisabled();
  await user.type(screen.getByLabelText("Type reset to go on"), "reset");
  await user.click(go);
  expect(resetDemo).toHaveBeenCalledOnce();
});

it("isn't there in a real install", async () => {
  at("settings/demo");
  openApp(JORDAN, {});
  expect(await screen.findByText("There's no page here")).toBeVisible();
  expect(screen.queryByRole("link", { name: "Demo" })).toBeNull();
});

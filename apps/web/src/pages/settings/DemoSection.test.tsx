import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { at, openApp, someone } from "../../test-utils/open";

const JORDAN = someone("administrator");

it("resets the demo once the word is typed", async () => {
  at("settings/demo");
  const resetDemo = vi.fn(() => Promise.resolve());
  openApp(
    { ...JORDAN, resets: true },
    {
      settings: { resetDemo, demoTests: () => Promise.resolve({ onPlan: false, ready: true }) },
    },
  );
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: "Reset the demo" }));
  const go = screen.getByRole("button", { name: "Reset everything" });
  expect(go).toBeDisabled();
  await user.type(screen.getByLabelText("Type reset to go on"), "reset");
  await user.click(go);
  expect(resetDemo).toHaveBeenCalledOnce();
});

it("turns test runs over to a Claude subscription, once there's a token for one", async () => {
  at("settings/demo");
  const setDemoTests = vi.fn((onPlan: boolean) => Promise.resolve({ onPlan, ready: true }));
  const demoTests = vi
    .fn()
    .mockResolvedValueOnce({ onPlan: false, ready: false })
    .mockResolvedValue({ onPlan: false, ready: true });
  const settings = { demoTests, setDemoTests };
  const { unmount } = openApp({ ...JORDAN, resets: true }, { settings });
  const name = /Claude subscription for test runs/;
  expect(await screen.findByRole("switch", { name })).toBeDisabled();
  expect(screen.getByText("CLAUDE_CODE_OAUTH_TOKEN")).toBeVisible();
  unmount();
  openApp({ ...JORDAN, resets: true }, { settings });
  await userEvent.setup().click(await screen.findByRole("switch", { name }));
  expect(setDemoTests).toHaveBeenCalledWith(true);
  expect(screen.getByRole("switch", { name })).toBeChecked();
});

it("isn't there in a real install", async () => {
  at("settings/demo");
  openApp(JORDAN, {});
  expect(await screen.findByText("There's no page here")).toBeVisible();
  expect(screen.queryByRole("link", { name: "Demo" })).toBeNull();
});

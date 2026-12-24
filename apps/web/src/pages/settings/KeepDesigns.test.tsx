import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ApiError, type Retention } from "../../api";
import { at, openApp, someone } from "../../test-utils/open";

const keeps = (over: Partial<Retention> = {}): Retention => ({
  ...{ least: 30, most: 3650, days: null, due: 0 },
  ...over,
});

function open(now: Retention, due = 0) {
  at("settings/workspace");
  const retention = vi.fn((days?: number) =>
    Promise.resolve(days === undefined ? now : { ...now, due }),
  );
  const keepFor = vi.fn((days: number | null) => Promise.resolve({ ...now, days }));
  const user = userEvent.setup();
  openApp(someone("administrator"), {
    settings: { retention, keepFor, copyPrompt: () => Promise.resolve({ copyPrompt: true }) },
  });
  return { user, retention, keepFor };
}
const panel = () => screen.findByRole("region", { name: "How long designs are kept" });

describe("how long designs are kept", () => {
  it("deletes nothing until the person has seen how many would go, and said yes", async () => {
    const { user, retention, keepFor } = open(keeps(), 3);
    const card = await panel();
    expect(card).toHaveTextContent("Every design is kept for good.");
    expect(card).toHaveTextContent("it still holds the design it was signed on");
    await user.type(within(card).getByRole("spinbutton"), "365");
    await user.click(within(card).getByRole("button", { name: "Save" }));
    const dialog = await screen.findByRole("dialog", { name: "Delete designs after 365 days?" });
    expect(retention).toHaveBeenLastCalledWith(365);
    expect(dialog).toHaveTextContent("3 versions of your designs are older than that now.");
    expect(within(dialog).getByRole("button", { name: "Cancel" })).toHaveFocus();
    expect(keepFor).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole("button", { name: "Delete 3 versions" }));
    expect(keepFor).toHaveBeenCalledWith(365);
    expect(card).toHaveTextContent("deleted after 365 days");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("goes back to keeping every design, and says why something wasn't saved", async () => {
    const { user, keepFor } = open(keeps({ days: 90 }));
    const card = await panel();
    keepFor.mockRejectedValueOnce(new ApiError(500, "It's down."));
    await user.click(within(card).getByRole("button", { name: "Keep every design" }));
    expect(await within(card).findByRole("alert")).toHaveTextContent("It's down.");
    await user.click(within(card).getByRole("button", { name: "Keep every design" }));
    expect(keepFor).toHaveBeenLastCalledWith(null);
    expect(await within(card).findByText("Every design is kept now.")).toBeVisible();
  });
});

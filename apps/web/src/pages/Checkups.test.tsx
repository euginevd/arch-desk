import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import type { Checkup } from "../api";
import { fakeDecisions } from "../test-utils/decisions";
import { at, openApp, someone } from "../test-utils/open";

const checkup = (id: string, state: Checkup["state"], over: Partial<Checkup> = {}): Checkup => ({
  ...{ decisionId: id, design: { id: `D-${id}`, name: `Design ${id}` }, team: "Claims", state },
  ...{ signedBy: "Alex", signedAt: "2026-01-10", dueOn: "2027-01-10", last: null },
  ...over,
});
const open = (list: Checkup[]) => {
  const checkAgain = vi.fn(() => Promise.resolve());
  at("decisions");
  openApp(someone("lead_reviewer"), {
    decisions: fakeDecisions(),
    systems: { checkups: () => Promise.resolve(list), checkAgain },
  });
  return checkAgain;
};
const table = async () =>
  within(await screen.findByRole("table", { name: "Decisions to check again" }));

it("shows the ones to check now, and the rest when asked", async () => {
  const last = { holds: false, note: "The supplier left.", by: "Grace", at: "2026-06-01" };
  open([checkup("1", "due", { last }), checkup("2", "soon"), checkup("3", "later")]);
  const shown = await table();
  expect(shown.getByText("Due now")).toBeVisible();
  expect(shown.getByText("Within a month")).toBeVisible();
  expect(shown.getByText(/The supplier left/)).toBeVisible();
  expect(shown.queryByText("Design 3")).toBeNull();
  await userEvent.click(screen.getByRole("button", { name: "Show all 3" }));
  expect(shown.getByText("Design 3")).toBeVisible();
  await userEvent.click(screen.getByRole("button", { name: "Show fewer" }));
  expect(shown.queryByText("Design 3")).toBeNull();
});

it("records whether a decision still holds, and when to look again", async () => {
  const checkAgain = open([checkup("1", "due")]);
  await table();
  await userEvent.click(screen.getByRole("button", { name: "Check Design 1 again" }));
  const dialog = within(screen.getByRole("dialog", { name: "Does 1 still hold?" }));
  await userEvent.selectOptions(dialog.getByLabelText("Your answer"), "It needs changing");
  await userEvent.type(dialog.getByLabelText("What has to change?"), "A new supplier");
  const when = dialog.getByLabelText("Check it again on");
  await userEvent.clear(when);
  await userEvent.type(when, "2028-01-10");
  await userEvent.click(dialog.getByRole("button", { name: "Save" }));
  expect(checkAgain).toHaveBeenCalledWith("1", {
    ...{ holds: false, note: "A new supplier", nextOn: "2028-01-10" },
  });
  await waitFor(() => {
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

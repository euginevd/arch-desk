import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { Emails } from "../../api";
import { design } from "../../test-utils/design";
import { fakeDecisions } from "../../test-utils/decisions";
import { at, openApp, someone } from "../../test-utils/open";

const EMAIL: Emails["emails"][number] = {
  id: "1",
  to: { name: "Alex", email: "alex@financialgroup.example" },
  kind: "to-decide",
  design: "D-0001",
  at: "2026-07-01T00:00:00.000Z",
  status: "not-sent",
  why: "demo",
  letter: { subject: "Ready for your decision: Case summaries", text: "Hi Alex," },
};
const open = (emails: Emails) => {
  // Its old address opens Workspace, which it's part of now.
  at("settings/emails");
  openApp(someone("administrator"), { settings: { emails: () => Promise.resolve(emails) } });
  return screen.findByRole("heading", { name: "Sent emails", level: 2 });
};

it("shows a demo's emails, each with its words", async () => {
  await open({ unsent: "demo", onlyTo: null, emails: [EMAIL] });
  expect(await screen.findByText(/no email leaves it/)).toBeInTheDocument();
  expect(screen.getByText("Ready for your decision: Case summaries")).toBeInTheDocument();
  expect(screen.getByText("Not sent")).toBeInTheDocument();
});

it("shows only the reference outside a demo, and why one wasn't sent", async () => {
  await open({
    ...{ unsent: null, onlyTo: null },
    emails: [{ ...EMAIL, letter: null, why: "switched-off" }],
  });
  const table = within(await screen.findByRole("table", { name: "Every email" }));
  expect(table.getByText("D-0001")).toBeInTheDocument();
  expect(table.getByText("They turned emails off")).toBeInTheDocument();
});

it("lets a reviewer hand a design over", async () => {
  Element.prototype.scrollIntoView = vi.fn();
  const handOver = vi.fn(() => Promise.resolve());
  at("designs/D-1");
  openApp(someone("named_architect"), {
    review: {
      open: () => Promise.resolve({ page: design({ mayHandOver: true }), tag: "t" }),
      reviewers: () => Promise.resolve([{ id: "p-priya", name: "Priya" }]),
      handOver,
    },
    decisions: fakeDecisions(),
  });
  fireEvent.click(await screen.findByRole("button", { name: "Hand over" }));
  const dialog = within(screen.getByRole("dialog"));
  expect(await dialog.findByLabelText("Next reviewer")).toHaveValue("p-priya");
  fireEvent.click(dialog.getByRole("button", { name: "Hand over" }));
  await waitFor(() => {
    expect(handOver).toHaveBeenCalledWith("D-1", "p-priya");
  });
});

it("puts someone's email choice back when it can't be saved", async () => {
  at("designs");
  const setEmails = vi.fn(() => Promise.reject(new Error("No")));
  openApp(someone("named_architect"), {
    session: { setEmails },
    designs: { list: () => Promise.resolve([]) },
  });
  fireEvent.click(await screen.findByRole("button", { name: /^Alex/ }));
  const choice = screen.getByRole("switch", { name: /^Email me/ });
  expect(choice).toBeChecked();
  fireEvent.click(choice);
  expect(setEmails).toHaveBeenCalledWith(false);
  await waitFor(() => {
    expect(choice).toBeChecked();
  });
});

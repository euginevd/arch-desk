import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { SettingsApi } from "../api";
import { at, openApp, someone } from "../test-utils/open";

const entry = (id: number, what: string, by: string | null) => ({
  ...{ id, at: "2026-12-05T01:00:00.000Z", by, action: "x.y", what },
});
const auditFilters = () =>
  Promise.resolve({
    kinds: [
      { id: "work" as const, count: 3 },
      { id: "rules" as const, count: 1 },
    ],
    people: [{ id: "p-1", name: "Jordan Lee" }],
  });
const open = (settings: Partial<SettingsApi>, me = someone("administrator"), path = "audit") => {
  at(path);
  return { user: userEvent.setup(), ...openApp(me, { settings: { auditFilters, ...settings } }) };
};
const none = () => Promise.resolve({ entries: [], next: null });

describe("Audit", () => {
  it("shows what, who and when, and older entries on request", async () => {
    const audit = vi.fn((before: number | null = null) =>
      Promise.resolve(
        before === null
          ? { entries: [entry(9, "Turned Assurance Team on", "Jordan Lee")], next: 9 }
          : { entries: [entry(8, "Loaded rules version 2.4", null)], next: null },
      ),
    );
    const { user } = open({ audit }, someone("risk_audit"));
    const row = (await screen.findByText("Turned Assurance Team on")).closest("li") as HTMLElement;
    expect(row).toHaveTextContent("Jordan Lee");
    expect(within(row).queryByRole("button")).toBeNull();
    expect(screen.getByText(/4 entries/)).toHaveTextContent("The database refuses to change");
    await user.click(screen.getByRole("button", { name: "Show older" }));
    expect((await screen.findByText("Loaded rules version 2.4")).closest("li")).toHaveTextContent(
      "arch-desk",
    );
    expect(audit).toHaveBeenLastCalledWith(9, { kind: undefined, by: "", q: "" });
    expect(screen.queryByRole("button", { name: "Show older" })).toBeNull();
  });

  it("filters by kind, person and words, and exports what it shows", async () => {
    const audit = vi.fn<SettingsApi["audit"]>(none);
    const { user } = open({ audit });
    await user.click(await screen.findByRole("button", { name: "Rules 1" }));
    expect(window.location.hash).toBe("#/audit/rules");
    await user.selectOptions(screen.getByRole("combobox", { name: "Who" }), "Jordan Lee");
    await user.type(screen.getByRole("searchbox", { name: "Search the audit log" }), "version 2");
    await waitFor(() => {
      expect(audit).toHaveBeenLastCalledWith(null, { kind: "rules", by: "p-1", q: "version 2" });
    });
    expect(await screen.findByText("Nothing matches that.")).toBeVisible();
    expect(screen.getByRole("link", { name: "Export CSV" })).toHaveAttribute(
      "href",
      "/api/work/audit/export?kind=rules&by=p-1&q=version+2",
    );
  });

  it("links to the decision log only for someone who can read decisions", async () => {
    const { unmount } = open({ audit: none }, someone("risk_audit"));
    expect(await screen.findByRole("link", { name: "Decision log" })).toHaveAttribute(
      "href",
      "#/decisions",
    );
    unmount();
    const jordan = someone("administrator");
    open(
      { audit: none },
      { ...jordan, can: jordan.can.filter((each) => each !== "decisions.read") },
    );
    expect(await screen.findByText("Nothing has happened yet.")).toBeVisible();
    expect(screen.queryByRole("link", { name: "Decision log" })).toBeNull();
  });

  it("says when it won't load", async () => {
    open({ audit: () => Promise.reject(new Error("x")) });
    expect(await screen.findByRole("alert")).toHaveTextContent("Something went wrong.");
  });
});

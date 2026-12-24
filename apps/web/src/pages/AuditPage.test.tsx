import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { SettingsApi } from "../api";
import { at, openApp, holding, someone } from "../test-utils/open";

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
const open = (settings: Partial<SettingsApi>, me = someone("chief_architect"), path = "audit") => {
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
    const jordan = someone("chief_architect");
    open(
      { audit: none },
      { ...jordan, can: jordan.can.filter((each) => each !== "decisions.read") },
    );
    expect(await screen.findByText("Nothing has happened yet.")).toBeVisible();
    expect(screen.queryByRole("link", { name: "Decision log" })).toBeNull();
  });

  it("links an entry to its record, or to the page it changed", async () => {
    const entries = [
      {
        ...entry(9, "Signed DR-0002", "Alex Reid"),
        record: { kind: "decision" as const, id: "DR-0002" },
      },
      {
        ...entry(8, "Closed E-0001", "Alex Reid"),
        record: { kind: "exception" as const, id: "E-0001" },
      },
      { ...entry(7, "Added Sam", "Jordan Lee"), action: "person.add", record: null },
      { ...entry(6, "Signed in", "Jordan Lee"), action: "auth.sign_in", record: null },
    ];
    const audit = () => Promise.resolve({ entries, next: null });
    const { unmount } = open({ audit }, holding("chief_architect", "administrator"));
    const to = async (what: string) => {
      const row = (await screen.findByText(what)).closest("li") as HTMLElement;
      return within(row).queryByRole("link")?.getAttribute("href");
    };
    expect(await to("Signed DR-0002")).toBe("#/decisions/DR-0002");
    expect(await to("Closed E-0001")).toBe("#/decisions/E-0001");
    expect(await to("Added Sam")).toBe("#/settings/people");
    expect(await to("Signed in")).toBeUndefined();
    unmount();
    // Risk and audit can't open People and roles.
    open({ audit }, someone("risk_audit"));
    expect(await to("Added Sam")).toBeUndefined();
  });

  it("shows everything again when a filter finds nothing", async () => {
    const { user } = open({ audit: none }, someone("chief_architect"), "audit/rules");
    await user.click(await screen.findByRole("button", { name: "Show everything" }));
    expect(window.location.hash).toBe("#/audit");
  });

  it("says when it won't load", async () => {
    open({ audit: () => Promise.reject(new Error("x")) });
    expect(await screen.findByRole("alert")).toHaveTextContent("Something went wrong.");
  });
});

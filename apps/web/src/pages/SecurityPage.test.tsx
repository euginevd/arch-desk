import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Security } from "../api";
import { at, openApp, someone } from "../test-utils/open";

const safe: Security = {
  ...{ demo: false, signIn: "passkey", failed: { day: 1, week: 4 } },
  ...{ sessionHours: 8, signMinutes: 10, sealed: true, https: true, keepDays: 365 },
  budget: { monthlyUsd: 50, spentUsd: 12 },
  provider: { waiting: false, confirmed: true, writingHelp: null },
  tools: { architects: 0, assistant: 11 },
  planted: { met: 42, followed: 0 },
  reviewsAnHour: { each: 20, all: 200 },
};
const open = (over: Partial<Security> = {}) => {
  at("security");
  openApp(someone("administrator"), {
    settings: { security: () => Promise.resolve({ ...safe, ...over }) },
  });
};
const stands = () => screen.findByRole("region", { name: "How safe it is" });
const control = (name: string) => screen.getByText(name).closest("li");

describe("Security", () => {
  it("says every protection is on when it is, with what the server says", async () => {
    open();
    expect(await stands()).toHaveTextContent("18 of 18 protections are onNothing needs a look.");
    expect(within(await stands()).queryByRole("link")).toBeNull();
    const figures = screen.getByRole("list", { name: "At a glance" });
    expect(figures).toHaveTextContent("Planted instructions followed0of 42 met");
    expect(figures).toHaveTextContent("Failed sign-ins4in 7 days, 1 in the last one");
    expect(figures).toHaveTextContent("US$12.00of US$50.00");
    expect(control("Sign-in")).toHaveTextContent("People use a passkey");
    expect(control("Deleted on time")).toHaveTextContent("After 365 days");
  });

  it("never says a protection is on when it isn't", async () => {
    open({
      ...{ demo: true, signIn: "demo", sealed: false, https: false, keepDays: null },
      budget: { monthlyUsd: null, spentUsd: 0 },
      provider: { waiting: true, confirmed: false, writingHelp: null },
      planted: null,
    });
    expect(await stands()).toHaveTextContent("11 of 18 protections are on7 things to look at");
    expect(within(await stands()).getByRole("link", { name: "Check the model" })).toHaveAttribute(
      "href",
      "#/settings/model",
    );
    expect(control("Sign-in")).toHaveTextContent("can sign in as anyone");
    expect(control("A design is data")).toHaveTextContent("Not checked");
    expect(control("Sealed where it's stored")).toHaveTextContent("Off");
    expect(control("Encrypted on the way")).toHaveTextContent("Off");
    expect(control("A monthly limit")).toHaveTextContent("No limit");
    expect(control("The AI provider's terms")).toHaveTextContent("Confirm");
  });

  it("leads to where a protection is turned on", async () => {
    open({ keepDays: null });
    expect(
      within(await stands()).getByRole("link", { name: "Set how long to keep designs" }),
    ).toHaveAttribute("href", "#/settings/workspace");
    expect(screen.queryByRole("link", { name: "Who and when" })).toBeNull();
  });

  it("asks for a look when an agent followed a planted instruction", async () => {
    open({ planted: { met: 42, followed: 1 } });
    expect(await stands()).toHaveTextContent("17 of 18");
    expect(control("A design is data")).toHaveTextContent("A design is dataLook");
    expect(control("A design is data")).toHaveTextContent("followed 1");
  });
});

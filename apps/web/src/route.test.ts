import { describe, expect, it } from "vitest";
import { href, leaveOldAddress, parseRoute } from "./route";
import { day, when } from "./when";

describe("addresses", () => {
  it("reads the page, and what's after it", () => {
    expect(parseRoute("")).toEqual({ page: "home", path: [] });
    expect(parseRoute("#/designs")).toEqual({ page: "designs", path: [] });
    // Links to the old testing pages still open the review they name.
    expect(parseRoute("#/testing/reviews/r-1")).toEqual({
      page: "go-live",
      path: ["reviews", "r-1"],
    });
    // Two sections of Settings that have a page of their own now.
    expect(parseRoute("#/settings/audit")).toEqual({ page: "audit", path: [] });
    expect(parseRoute("#/settings/rules")).toEqual({ page: "standards", path: ["connection"] });
    expect(href("designs", "a/b")).toBe("#/designs/a%2Fb");
  });

  it.each([
    ["/desk#/reviews/r-1", "/"],
    ["/app", "/"],
    ["/desk/customers", "/"],
    ["/desk#/enrol/abc", "/#/enrol/abc"],
    ["/#/designs", "/#/designs"],
    ["/apple#/designs", "/apple#/designs"],
  ])("sends %s to %s", (from, to) => {
    window.history.replaceState(null, "", from);
    leaveOldAddress();
    expect(window.location.pathname + window.location.hash).toBe(to);
  });
});

describe("dates", () => {
  it("says today, and the year only when it isn't this one", () => {
    const now = new Date(2026, 11, 23, 12);
    expect(when(new Date(2026, 11, 23, 8, 40).toISOString(), now)).toBe("Today, 8:40 am");
    expect(when(new Date(2026, 11, 19, 10, 5).toISOString(), now)).toBe("19 Dec, 10:05 am");
    expect(when(new Date(2025, 11, 19, 10, 5).toISOString(), now)).toBe("19 Dec 2025, 10:05 am");
    expect(day("2027-01-31")).toBe("31 Jan 2027");
  });
});

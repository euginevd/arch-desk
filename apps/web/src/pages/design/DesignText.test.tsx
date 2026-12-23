import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Facts } from "./DesignText";

const facts = {
  owner: "Head of claims",
  technicalOwner: null,
  hosting: "Sydney",
  overseas: { says: "No, all of it stays in Sydney", answer: "no" as const },
  sensitivity: ["Confidential", "Personal"],
  systems: [],
};

describe("the key facts above a design", () => {
  it("lists what the design states, and leaves out what it doesn't", () => {
    render(<Facts facts={facts} />);
    const list = within(screen.getByLabelText("Key facts"));
    expect(list.getAllByRole("term").map((each) => each.textContent)).toEqual([
      "Business owner",
      "Runs in",
      "Data overseas",
      "Data sensitivity",
    ]);
    expect(list.getByText("Confidential, Personal")).toBeVisible();
  });

  it("isn't there when the design states none", () => {
    const none = { ...facts, owner: null, hosting: null, overseas: null, sensitivity: [] };
    render(<Facts facts={none} />);
    expect(screen.queryByLabelText("Key facts")).toBeNull();
  });
});

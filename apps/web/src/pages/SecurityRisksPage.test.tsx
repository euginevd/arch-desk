import { screen, within } from "@testing-library/react";
import { expect, it } from "vitest";
import type { SecurityRisks } from "../api";
import { anException } from "../test-utils/decisions";
import { at, openApp, someone } from "../test-utils/open";

const open = (risks: SecurityRisks) => {
  at("security-risks");
  openApp(someone("named_architect"), {
    review: { securityRisks: () => Promise.resolve(risks) },
  });
};
const threat = (id: string, signed: boolean) => ({
  ...{ threatModel: "TM-1", id, title: `Threat ${id}`, level: "high" as const },
  ...{ missing: "Limit it.", design: { id: "D-1", name: "Claims", team: "Claims team" }, signed },
});

it("lists each open threat and each exception, with a link to where it's from", async () => {
  open({
    threats: [threat("T-01", true), threat("T-02", false)],
    exceptions: [anException({ id: "E-0001", title: "Names go overseas", riskOwner: null })],
  });
  const threats = within(await screen.findByRole("table", { name: "Open threats" }));
  expect(threats.getByRole("link", { name: "Threat T-01" })).toHaveAttribute(
    "href",
    "#/designs/D-1/threats",
  );
  expect(threats.getByText("Not signed yet")).toBeVisible();
  const exceptions = within(screen.getByRole("table", { name: "Exceptions" }));
  expect(exceptions.getByRole("link", { name: "Names go overseas" })).toHaveAttribute(
    "href",
    "#/decisions/E-0001",
  );
  expect(exceptions.getByText("Not assigned")).toBeVisible();
});

it("says so when nothing is open", async () => {
  open({ threats: [], exceptions: [] });
  expect(await screen.findByText("No open security risks.")).toBeVisible();
});

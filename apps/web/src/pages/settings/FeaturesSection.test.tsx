import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ApiError, type Feature, type Features, type SettingsApi } from "../../api";
import { at, openApp, someone } from "../../test-utils/open";

const JORDAN = someone("administrator");
const feature = (over: Partial<Feature>): Feature => ({
  ...{ id: "threat-models", name: "Threat models", does: "On the words.", on: true },
  ...{ group: "design", locked: false, phaseOff: false, waitsFor: null, cant: null, team: null },
  ...over,
});
const ready = { note: null, built: { got: 1, of: 1 }, evaluated: { got: 1, of: 1 }, active: 0 };
const list = (): Feature[] => [
  feature({
    ...{ id: "architecture-team", name: "Architecture Team", does: "Reviews every design." },
    team: { ...ready, agents: [{ name: "Chief reviewer", does: "Joins them.", planned: false }] },
  }),
  feature({}),
  feature({
    ...{ id: "assurance-team", name: "Assurance Team", does: "Tests it.", group: "transition" },
    team: {
      ...{ note: "Built later.", active: 0 },
      agents: [
        { name: "Test analyst", does: "Runs the tests.", planned: false },
        { name: "Risk analyst", does: "Checks suppliers.", planned: true },
      ],
      ...{ built: { got: 1, of: 2 }, evaluated: { got: 0, of: 1 } },
    },
  }),
];
const page = (features: Feature[], off: readonly string[] = []): Features => ({
  phases: [
    { id: "design", name: "Design", on: !off.includes("design") },
    { id: "transition", name: "Transition", on: !off.includes("transition") },
    { id: "operate", name: "Operate", on: true },
  ],
  features: features.map((each) => ({ ...each, phaseOff: off.includes(each.group) })),
});
const open = (features: Feature[], settings: Partial<SettingsApi> = {}, me = JORDAN) => {
  at("settings/features");
  const switchFeature = vi.fn((id: string, on: boolean) =>
    Promise.resolve(
      page(
        features.map((each) => (each.id === id ? { ...each, on } : each)),
        on ? [] : [id],
      ),
    ),
  );
  return {
    ...{ user: userEvent.setup(), switchFeature },
    ...openApp(me, {
      settings: { features: () => Promise.resolve(page(features)), switchFeature, ...settings },
    }),
  };
};
const flip = (name: string) => screen.findByRole("switch", { name });

describe("Features", () => {
  it("switches one at once, and asks first before a team goes off", async () => {
    const { user, switchFeature, onMe } = open(list());
    await user.click(await flip("Threat models"));
    expect(switchFeature).toHaveBeenLastCalledWith("threat-models", false);
    await waitFor(() => {
      expect(screen.getByRole("switch", { name: "Threat models" })).not.toBeChecked();
    });
    // The menu is read again.
    expect(onMe).toHaveBeenCalled();

    await user.click(await flip("Assurance Team"));
    expect(switchFeature).toHaveBeenCalledTimes(1);
    const dialog = within(screen.getByRole("dialog", { name: "Disable Assurance Team?" }));
    expect(dialog.getByText(/The server refuses it/)).toBeVisible();
    expect(dialog.getByText(/audit log with your name/)).toBeVisible();
    await user.click(dialog.getByRole("button", { name: "Disable it" }));
    expect(switchFeature).toHaveBeenLastCalledWith("assurance-team", false);
  });

  it("asks before a phase goes off, and then shows its features off", async () => {
    const { user, switchFeature } = open(list());
    await user.click(await flip("Design phase"));
    expect(switchFeature).not.toHaveBeenCalled();
    const dialog = within(screen.getByRole("dialog", { name: "Disable the Design phase?" }));
    expect(dialog.getByText(/All of them go off/)).toBeVisible();
    await user.click(dialog.getByRole("button", { name: "Disable it" }));
    expect(switchFeature).toHaveBeenLastCalledWith("design", false);
    expect(await screen.findByText(/This phase is off/)).toBeVisible();
    expect(await flip("Threat models")).not.toBeChecked();
    expect(await flip("Threat models")).toBeDisabled();
    // Assurance is the last team that works now.
    expect(await flip("Transition phase")).toBeDisabled();
    expect(await flip("Design phase")).toBeEnabled();
  });

  it("leaves out a phase with no features yet", async () => {
    open(list());
    expect(await screen.findByRole("heading", { name: "Transition" })).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Operate" })).toBeNull();
  });

  it("keeps being on apart from being ready", async () => {
    open(list());
    const ready = await screen.findByRole("region", { name: "How ready Assurance Team is" });
    expect(ready).toHaveTextContent("Partially implementedNot evaluated");
    expect(ready).toHaveTextContent("1 of 2 agents are built, and none has been evaluated.");
    expect(await flip("Assurance Team")).toBeChecked();
  });

  it("says why a team can't go off", async () => {
    const switchFeature = () => Promise.reject(new ApiError(409, "A go-live review is running."));
    const { user } = open(list(), { switchFeature });
    await user.click(await flip("Assurance Team"));
    await user.click(screen.getByRole("button", { name: "Disable it" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("A go-live review is running.");
    expect(await flip("Assurance Team")).toBeChecked();
  });

  it("can't change one that's locked, not ready, or the last team", async () => {
    const [team] = list();
    open([
      ...(team ? [team] : []),
      feature({ id: "emails", name: "Emails", locked: true }),
      feature({ id: "tests-on-plan", name: "Plan", on: false, cant: "Get a token." }),
    ]);
    expect(await flip("Architecture Team")).toBeDisabled();
    expect(await flip("Emails")).toBeDisabled();
    expect(screen.getByText("Set in this install's settings file.")).toBeVisible();
    expect(await flip("Design phase")).toBeDisabled();
    expect(await flip("Plan")).toBeDisabled();
    expect(screen.getByText("Get a token.")).toBeVisible();
  });

  it.each(["settings/teams", "settings/demo"])("opens from the old address, %s", async (old) => {
    at(old);
    openApp(JORDAN, { settings: { features: () => Promise.resolve(page(list())) } });
    expect(await screen.findByRole("heading", { level: 1, name: "Features" })).toBeVisible();
  });

  it("isn't there when the settings file takes it away", async () => {
    open(list(), {}, { ...JORDAN, featuresPage: false });
    expect(await screen.findByText("There's no page here")).toBeVisible();
    expect(screen.queryByRole("link", { name: "Features" })).toBeNull();
  });
});

describe("resetting a demo", () => {
  it("waits for the word", async () => {
    const resetDemo = vi.fn(() => Promise.resolve());
    const { user } = open(list(), { resetDemo }, { ...JORDAN, resets: true });
    await user.click(await screen.findByRole("button", { name: "Reset the demo" }));
    const go = screen.getByRole("button", { name: "Reset everything" });
    expect(go).toBeDisabled();
    await user.type(screen.getByLabelText("Type reset to go on"), "reset");
    await user.click(go);
    expect(resetDemo).toHaveBeenCalledOnce();
  });

  it("isn't there in a real install", async () => {
    open(list());
    await flip("Threat models");
    expect(screen.queryByRole("button", { name: "Reset the demo" })).toBeNull();
  });
});

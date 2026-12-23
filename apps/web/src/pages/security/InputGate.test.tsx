import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { Gate, GateApi, Markings } from "../../api";
import { MarkingsPanel } from "../settings/MarkingsPanel";
import { InputGate } from "./InputGate";

const gate: Gate = {
  stopped: 3,
  kept: 1,
  events: [
    {
      ...{ at: new Date().toISOString(), by: "Sam Rivera", place: "upload", kind: "instruction" },
      ...{ aim: "injection", hidden: true, outcome: "stopped" },
    },
    {
      ...{ at: new Date().toISOString(), by: null, place: "draft", kind: "password" },
      ...{ aim: "secret", hidden: false, outcome: "kept" },
    },
  ],
  score: {
    gate: "1.0.0",
    byAim: { injection: { sent: 10, stopped: 7 } },
    ...{ seen: { sent: 9, stopped: 8 }, held: { sent: 4, stopped: 2 } },
    ...{ firstTries: [], clean: { sent: 6, stopped: 0 } },
    through: [{ id: "RT-9", aim: "injection", says: "Asks in Korean" }],
    notTested: ["Viruses."],
  },
};
const api = (over: Partial<GateApi>) => over as GateApi;

describe("the first gate", () => {
  it("shows what was stopped, the score on new attacks, and what isn't tested", async () => {
    render(<InputGate api={api({ get: () => Promise.resolve(gate) })} />);
    const score = await screen.findByRole("region", { name: "Against our own attacks" });
    expect(score).toHaveTextContent("New attacks it was never changed for: 2 of 4.");
    expect(score).toHaveTextContent("False alarms: 0 of 6");
    const recent = screen.getByRole("region", { name: "Stopped lately" });
    expect(recent).toHaveTextContent("3 in the last 30 days, and 1 kept");
    const [first, second] = within(recent).getAllByRole("listitem");
    expect(first).toHaveTextContent("Words aimed at the AI, hiddenSam Rivera, in an upload");
    expect(second).toHaveTextContent("Someone who has left");
    expect(second).toHaveTextContent("Kept as a false alarm");
    const gaps = screen.getByRole("region", { name: "What this doesn't show" });
    expect(gaps).toHaveTextContent("Viruses.");
    expect(gaps).toHaveTextContent("Attacks that got through: 1Asks in Korean");
  });

  it("says so when it can't load", async () => {
    render(<InputGate api={api({ get: () => Promise.reject(new Error("No.")) })} />);
    expect(await screen.findByRole("alert")).toBeInTheDocument();
  });
});

describe("the markings", () => {
  it("shows each way to reach a model, and saves a new limit", async () => {
    const now: Markings = {
      inUse: "anthropic",
      limits: { anthropic: "confidential", local: "confidential" },
    };
    const setMarking = vi.fn((route: string, highest: Markings["limits"][string]) =>
      Promise.resolve({ ...now, limits: { ...now.limits, [route]: highest } }),
    );
    render(
      <MarkingsPanel connected api={api({ markings: () => Promise.resolve(now), setMarking })} />,
    );
    const direct = await screen.findByRole("combobox", { name: /Claude direct/ });
    expect(direct).toHaveValue("confidential");
    await userEvent.selectOptions(direct, "internal");
    expect(setMarking).toHaveBeenCalledWith("anthropic", "internal");
    expect(await screen.findByText(/^Saved\./)).toBeInTheDocument();
    expect(direct).toHaveValue("internal");
  });
});

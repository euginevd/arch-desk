import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, type Budget, type Models, type ModelsApi } from "../../api";
import { at, openApp, someone } from "../../test-utils/open";
import { aBudget, aModel, aProvider, aScore, aTest } from "../../test-utils/rules-and-models";

const haiku = aModel("haiku", "Haiku", { state: "tested", tested: true, inUse: true });
const sonnet = aModel("sonnet", "Sonnet");
const models = (over: Partial<Models> = {}): Models => ({
  inUse: {
    ...{ models: [{ id: "haiku", name: "Haiku" }], source: "default", tested: true },
    ...{ chosenBy: null, chosenAt: null, message: null },
  },
  models: [haiku, sonnet],
  providers: [aProvider()],
  practice: false,
  testsOnPlan: false,
  writingHelp: null,
  testing: null,
  ...over,
});

function open(list: Models, fakes: Partial<ModelsApi> = {}, budget: Budget = aBudget()) {
  at("settings/model");
  const api = {
    list: vi.fn(() => Promise.resolve(list)),
    budget: vi.fn(() => Promise.resolve(budget)),
  };
  return {
    ...{ user: userEvent.setup(), api },
    ...openApp(someone("administrator"), { models: { ...api, ...fakes } }),
  };
}
const rowOf = async (name: string) => {
  const list = await screen.findByRole("region", { name: "Models" });
  return within(list).getByText(name).closest("li") as HTMLElement;
};

describe("how designs reach the AI", () => {
  const route = async () =>
    (await screen.findByText("Claude direct", { selector: "b" })).closest("li");

  it("says the model only helps people write, while built-in checks review", async () => {
    open(models({ practice: true, writingHelp: "Haiku" }));
    expect(await route()).toHaveTextContent("Haiku helps people write a design");
    expect(await route()).toHaveTextContent("Reviews don't use it");
    expect(await route()).toHaveTextContent("Writing help only");
  });

  it("says nothing is sent when no model is connected", async () => {
    open(models({ practice: true }));
    expect(await route()).toHaveTextContent("nothing is sent");
    expect(await route()).toHaveTextContent("Not connected");
  });
});

describe("the models", () => {
  it("shows each one's price and standing, and no way to switch to an untested one", async () => {
    const long = { over: 100_000, input: 0.5, output: 2.5 };
    open(
      models({
        models: [
          { ...haiku, price: { input: 0.1, output: 0.5, checkedOn: "2026-12-23", long } },
          sonnet,
          aModel("opus", "Opus", {
            state: "missed",
            price: null,
            agents: [
              {
                ...{ name: "chief-architect", title: "Chief reviewer", version: "1.0.0" },
                score: aScore({ passes: false, misses: ["Serious problems found: 70%."] }),
              },
            ],
          }),
        ],
      }),
    );
    const first = await rowOf("Haiku");
    expect(first).toHaveTextContent("US$0.10 in, US$0.50 out. US$0.50 and US$2.50 once a prompt");
    expect(first).toHaveTextContent("EvaluatedIn use");
    expect(within(first).queryByRole("button")).toBeNull();
    const second = await rowOf("Sonnet");
    expect(second).toHaveTextContent("Not evaluated");
    expect(second).toHaveTextContent("Not evaluated");
    expect(within(second).getAllByRole("button")).toHaveLength(1);
    expect(screen.queryByRole("button", { name: /Switch to/ })).toBeNull();
    const third = await rowOf("Opus");
    expect(third).toHaveTextContent("No price here");
    expect(third).toHaveTextContent("Serious problems found: 70%.");
  });

  it("switches to a tested one", async () => {
    const tested = { ...sonnet, state: "tested" as const, tested: true };
    const choose = vi.fn(() =>
      Promise.resolve(
        models({
          models: [
            { ...haiku, inUse: false },
            { ...tested, inUse: true },
          ],
          inUse: {
            ...models().inUse,
            ...{ source: "choice", chosenBy: "Jordan Lee", chosenAt: "2026-12-05T01:00:00.000Z" },
          },
        }),
      ),
    );
    const { user } = open(models({ models: [haiku, tested] }), { choose });
    await user.click(await screen.findByRole("button", { name: "Switch to Sonnet" }));
    expect(choose).toHaveBeenCalledWith("sonnet");
    expect(await screen.findByText("Reviews now run on Sonnet.")).toBeVisible();
    expect(await rowOf("Sonnet")).toHaveTextContent("In use");
    expect(screen.getByText(/Jordan Lee chose the one in use/)).toBeVisible();
  });

  it("offers the way back when the one in use has stopped being tested", async () => {
    const message = "This model isn't tested for the agents' versions now, so reviews stop.";
    const choose = vi.fn(() => Promise.reject(new ApiError(409, "It hasn't passed.")));
    const { user } = open(
      models({ inUse: { ...models().inUse, source: "choice", tested: false, message } }),
      { choose },
    );
    expect(await screen.findByText(message)).toBeVisible();
    await user.click(screen.getByRole("button", { name: /Go back to the model/ }));
    expect(choose).toHaveBeenCalledWith(null);
    expect(await screen.findByRole("alert")).toHaveTextContent("It hasn't passed.");
  });

  it("says when they won't load", async () => {
    open(models(), { list: () => Promise.reject(new ApiError(500, "It's down.")) });
    expect(await screen.findByRole("alert")).toHaveTextContent("It's down.");
  });
});

describe("what the provider keeps", () => {
  it("stands first until it's confirmed, with where each fact came from", async () => {
    const at = "2026-12-23T01:00:00.000Z";
    const confirmProvider = vi.fn(() =>
      Promise.resolve(models({ providers: [aProvider({ confirmed: { by: "Jordan Lee", at } })] })),
    );
    const { user } = open(models({ providers: [aProvider({ needed: true })] }), {
      confirmProvider,
    });
    const card = await screen.findByRole("region", { name: "What Anthropic keeps" });
    expect(card).toHaveTextContent("No design is sent to Anthropic until you confirm this.");
    expect(card).toHaveTextContent("It deletes what's sent within 30 days.");
    expect(within(card).getByRole("link", { name: "How long it keeps data" })).toHaveAttribute(
      "href",
      "https://provider.example/keeps",
    );
    const button = within(card).getByRole("button", { name: "Confirm" });
    expect(button).toBeDisabled();
    await user.click(within(card).getByRole("checkbox"));
    await user.click(button);
    expect(confirmProvider).toHaveBeenCalledWith(expect.objectContaining({ id: "anthropic" }));
    expect(await screen.findByText(/Jordan Lee confirmed this/)).toBeVisible();
    expect(screen.queryByRole("button", { name: "Confirm" })).toBeNull();
  });

  it("says when one model keeps more than the others", async () => {
    open(models({ models: [haiku, { ...sonnet, keeps: "Kept for 30 days." }] }));
    expect(await rowOf("Sonnet")).toHaveTextContent("Kept for 30 days.");
  });
});

describe("testing a model", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("says what it costs, and spends nothing until the person says yes", async () => {
    const startTest = vi
      .fn<ModelsApi["startTest"]>()
      .mockRejectedValueOnce(new ApiError(503, "The test can't run yet."))
      .mockResolvedValueOnce(aTest());
    const over = { ...sonnet, estimate: { ...sonnet.estimate, overBudget: true } };
    const { user, api } = open(models({ models: [haiku, over] }), { startTest });
    const ask = async () => {
      await user.click(await screen.findByRole("button", { name: "Run the evaluation on Sonnet" }));
      return screen.getByRole("dialog", { name: "Check Sonnet?" });
    };
    let dialog = await ask();
    expect(dialog).toHaveTextContent("This spends real money. It should cost about US$8.20.");
    expect(dialog).toHaveTextContent("past this month's budget");
    expect(within(dialog).getByRole("button", { name: "Cancel" })).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(startTest).not.toHaveBeenCalled();

    dialog = await ask();
    await user.click(within(dialog).getByRole("button", { name: "Spend about US$8.20" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("can't run yet");
    api.list.mockResolvedValue(models({ testing: aTest() }));
    await user.click(within(dialog).getByRole("button", { name: "Spend about US$8.20" }));
    expect(startTest).toHaveBeenLastCalledWith("sonnet");
    expect(await screen.findByText("Waiting for the engine to start it")).toBeVisible();
    // One at a time.
    expect(screen.queryByRole("button", { name: /Run the evaluation/ })).toBeNull();
  });

  it("says when it can't know the cost, and carries on from a stopped test", async () => {
    const lastTest = aTest({ status: "stopped", done: 5, total: 34, costUsd: 1.5 });
    const estimate = { ...sonnet.estimate, usd: null };
    const { user } = open(models({ models: [{ ...sonnet, estimate, lastTest }] }));
    expect(await rowOf("Sonnet")).toHaveTextContent(
      "The last evaluation was stopped after 5 of 34 reviews and cost US$1.50",
    );
    await user.click(screen.getByRole("button", { name: "Run the evaluation on Sonnet" }));
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("we can't say how much");
    expect(dialog).toHaveTextContent("It carries on from the last evaluation");
    expect(within(dialog).getByRole("button", { name: /Spend the money/ })).toBeVisible();
  });

  it("shows how far it's got by itself, waits while the tab is hidden, and ends", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const test = vi
      .fn<ModelsApi["test"]>()
      .mockRejectedValueOnce(new ApiError(0, "One missed answer."))
      .mockResolvedValueOnce(aTest({ status: "running", done: 3, total: 34, costUsd: 0.7 }))
      .mockResolvedValue(aTest({ status: "done", done: 34, total: 34 }));
    const { api } = open(models({ testing: aTest() }), { test });
    await screen.findByText("Waiting for the engine to start it");
    const wait = () => act(() => vi.advanceTimersByTimeAsync(4000));
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    await wait();
    expect(test).not.toHaveBeenCalled();
    hidden.mockReturnValue(false);
    await wait();
    expect(screen.queryByRole("alert")).toBeNull();
    await wait();
    expect(screen.getByText("3 of 34 reviews finished")).toBeVisible();
    expect(screen.getByRole("meter", { name: "Reviews finished" })).toBeVisible();
    expect(screen.getByText(/US\$0.70 so far/)).toBeVisible();
    api.list.mockResolvedValue(models());
    await wait();
    await waitFor(() => {
      expect(screen.queryByRole("region", { name: "Checking Sonnet" })).toBeNull();
    });
    const calls = test.mock.calls.length;
    await wait();
    expect(test).toHaveBeenCalledTimes(calls);
  });

  it("stops one", async () => {
    const running = aTest({ status: "running", done: 3, total: 34, costUsd: null });
    const stopTest = vi.fn(() => Promise.resolve(aTest({ status: "stopped" })));
    const { user, api } = open(models({ testing: { ...running, problem: "It's slow." } }), {
      stopTest,
    });
    const card = await screen.findByRole("region", { name: "Checking Sonnet" });
    expect(card).toHaveTextContent("Its cost isn't known");
    expect(card).toHaveTextContent("It's slow.");
    api.list.mockResolvedValue(models());
    await user.click(within(card).getByRole("button", { name: "Stop the evaluation" }));
    expect(stopTest).toHaveBeenCalledWith("t-1");
    await waitFor(() => {
      expect(card).not.toBeInTheDocument();
    });
  });
});

describe("the monthly budget", () => {
  const near = aBudget({
    ...{ monthlyUsd: 10, spentUsd: 8.5, state: "near", unpricedTokens: 1200, waiting: 2 },
    ...{ spentOn: { "design-review": 8, other: 0.5 }, message: "US$8.50 of US$10.00 is used." },
  });

  it("shows what's spent, on what, and what isn't counted", async () => {
    open(models(), {}, near);
    const card = await screen.findByRole("region", { name: "Monthly budget" });
    expect(card).toHaveTextContent("US$8.50 spent this month, of US$10.00.");
    expect(card).toHaveTextContent("Design reviews US$8.00. other US$0.50.");
    expect(card).toHaveTextContent("1,200 tokens ran on a model with no price");
    expect(card).toHaveTextContent("US$8.50 of US$10.00 is used. Waiting now: 2.");
    expect(within(card).getByRole("meter")).toHaveAttribute("aria-valuenow", "8.5");
  });

  it("sets an amount, and takes the limit away", async () => {
    const setBudget = vi.fn((monthlyUsd: number | null) =>
      Promise.resolve(aBudget({ monthlyUsd, state: monthlyUsd === null ? "none" : "ok" })),
    );
    const { user } = open(models(), { setBudget });
    const box = await screen.findByRole("spinbutton", { name: /Most to spend/ });
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    await user.type(box, "25.50");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(setBudget).toHaveBeenCalledWith(25.5);
    expect(await screen.findByText("Budget saved.")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Take the limit away" }));
    expect(setBudget).toHaveBeenLastCalledWith(null);
    expect(await screen.findByText("There's no limit now.")).toBeVisible();
    expect(box).toHaveValue(null);
  });

  it("says why it wasn't saved, or won't load", async () => {
    const { unmount } = open(models(), {
      setBudget: () => Promise.reject(new ApiError(400, "Give an amount in US dollars.")),
    });
    const box = await screen.findByRole("spinbutton");
    fireEvent.change(box, { target: { value: "5" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Give an amount in US dollars.");
    unmount();
    open(models(), { budget: () => Promise.reject(new ApiError(500, "It's down.")) });
    expect(await screen.findByRole("alert")).toHaveTextContent("It's down.");
  });
});

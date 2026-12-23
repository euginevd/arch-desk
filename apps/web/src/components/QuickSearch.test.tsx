import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { at } from "../test-utils/open";
import { aDesign } from "../test-utils/designs";
import { hitsFor, QuickSearch } from "./QuickSearch";

const ARCHITECT = [
  { id: "home", label: "Today" },
  { id: "designs", label: "Designs" },
];
const REQUESTER = [
  { id: "requester", label: "Home" },
  { id: "requests", label: "Designs" },
];
const photos = aDesign({
  id: "D-6",
  name: "Claim photo reader",
  team: { id: "c", name: "Claims", architect: null },
});
const quotes = aDesign({
  id: "D-3",
  name: "Cover quotes",
  team: { id: "m", name: "Members", architect: null },
});
const labels = (...given: Parameters<typeof hitsFor>) => hitsFor(...given).map((hit) => hit.label);

describe("what it finds", () => {
  it("lists the pages, then the designs, before anything is typed", () => {
    expect(labels("", ARCHITECT, [photos, quotes], true)).toEqual([
      "Today",
      "Designs",
      "Claim photo reader",
      "Cover quotes",
    ]);
  });

  it("finds a design by its name, number or team, in any case", () => {
    for (const words of ["PHOTO", "d-6", " claims "]) {
      expect(labels(words, ARCHITECT, [photos, quotes], false)).toEqual(["Claim photo reader"]);
    }
  });

  it("offers the words to the desk last, for someone who can ask it", () => {
    expect(hitsFor(" photo ", ARCHITECT, [photos], true).at(-1)).toEqual({
      id: "ask",
      label: "photo",
      hint: "Ask the desk",
    });
    expect(labels("nothing here", ARCHITECT, [photos], false)).toEqual([]);
  });

  it("opens a design in the portal it's searched from", () => {
    expect(hitsFor("photo", ARCHITECT, [photos], false)[0]?.to).toBe("#/designs/D-6");
    expect(hitsFor("photo", REQUESTER, [photos], false)[0]?.to).toBe("#/requests/D-6");
  });

  it("shows no more than eight designs", () => {
    const many = Array.from({ length: 12 }, (_, n) => aDesign({ id: `D-${String(n)}` }));
    expect(hitsFor("d-", [], many, false)).toHaveLength(8);
  });
});

describe("the search box", () => {
  beforeEach(() => {
    at("home");
  });
  const box = () => screen.getByRole("combobox");
  const open = async (over: Partial<Parameters<typeof QuickSearch>[0]> = {}) => {
    const user = userEvent.setup();
    const onAsk = vi.fn();
    render(
      <QuickSearch
        pages={ARCHITECT}
        designs={() => Promise.resolve([photos, quotes])}
        onAsk={onAsk}
        {...over}
      />,
    );
    await user.keyboard("/");
    return { user, onAsk };
  };

  it("opens with / or Ctrl K, moves with the arrows and goes with Enter", async () => {
    const { user } = await open();
    expect(box()).toHaveFocus();
    await screen.findByRole("option", { name: /Claim photo reader/ });
    await user.keyboard("{ArrowDown}{ArrowDown}");
    const chosen = screen.getByRole("option", { name: /Claim photo reader/ });
    expect(chosen).toHaveAttribute("aria-selected", "true");
    expect(box()).toHaveAttribute("aria-activedescendant", chosen.id);
    await user.keyboard("{Enter}");
    expect(window.location.hash).toBe("#/designs/D-6");
    expect(screen.queryByRole("dialog")).toBeNull();
    await user.keyboard("{Control>}k{/Control}");
    expect(box()).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("hands what's typed to the desk", async () => {
    const { user, onAsk } = await open();
    await user.type(box(), "Who owns backups?{Enter}");
    expect(onAsk).toHaveBeenCalledWith("Who owns backups?");
  });

  it("still finds pages when the designs won't load, and says when nothing matches", async () => {
    const { user } = await open({
      designs: () => Promise.reject(new Error("down")),
      onAsk: undefined,
    });
    expect(screen.getAllByRole("option")).toHaveLength(2);
    await user.type(box(), "zebra");
    expect(screen.getByRole("status")).toHaveTextContent("Nothing matches.");
  });

  describe("inside the designs", () => {
    const within = (over = {}) => ({
      id: "D-3",
      name: "Cover quotes",
      team: "Members",
      version: 1,
      hits: [
        { section: "s-3", heading: "Hosting", snippet: "Runs in <b>Dublin</b>, on two servers" },
      ],
      ...over,
    });
    const answer = (...found: ReturnType<typeof within>[]) => ({
      found,
      leftOut: 0,
      searched: 2,
      textGone: 0,
    });

    it("looks once the typing stops, and shows the part and the words", async () => {
      const inside = vi.fn(() => Promise.resolve(answer(within())));
      const { user } = await open({ inside });
      await user.type(box(), "du");
      expect(screen.queryByText(/Looking inside/)).toBeNull();
      await user.type(box(), "blin");
      expect(screen.getByRole("status")).toHaveTextContent("Looking inside the designs…");
      const hit = await screen.findByRole("option", { name: /Cover quotes/ });
      expect(hit).toHaveTextContent("Runs in <b>Dublin</b>, on two servers");
      expect(hit).toHaveTextContent("Hosting");
      expect(inside.mock.calls).toEqual([["dublin"]]);
      await user.keyboard("{Enter}");
      expect(window.location.hash).toBe("#/designs/D-3");
    });

    it("shows a design once when its name matches too", () => {
      const found = [within(), within({ id: "D-6", name: "Claim photo reader" })];
      expect(hitsFor("quotes", ARCHITECT, [photos, quotes], false, found)).toHaveLength(2);
    });

    it("still finds names when it can't look inside", async () => {
      const { user } = await open({ inside: () => Promise.reject(new Error("down")) });
      await user.type(box(), "quotes");
      await screen.findByRole("option", { name: /Cover quotes/ });
      await waitFor(() => {
        expect(screen.queryByText(/Looking inside/)).toBeNull();
      });
    });
  });
});

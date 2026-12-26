import { act, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { JourneyScene } from "./JourneyScene";
import { ModelScene } from "./ModelScene";
import { ReviewScene } from "./ReviewScene";
import { REVIEWERS } from "./scene";

const SCENES = [
  {
    Scene: JourneyScene,
    names: ["Duplicates", "Reuse", "Rules", "Cost today", "Path"],
    first: "Maeve says what she'd like to change",
    last: "Backed, and ready for a business case",
    steps: 9,
  },
  {
    Scene: ReviewScene,
    first: "A design arrives for review",
    last: "Decision made and signed by Alex",
    steps: 8,
  },
  {
    Scene: ModelScene,
    first: "Jordan opens the evaluation scores",
    last: "AI model B is in use",
    steps: 8,
  },
];
/** The setting, and a way to change it while the page is open. */
function reducedMotion(matches: boolean) {
  const setting = Object.assign(new EventTarget(), { matches });
  vi.stubGlobal("matchMedia", () => setting);
  return (next: boolean) => {
    setting.matches = next;
    setting.dispatchEvent(new Event("change"));
  };
}
/** A clock the test moves by hand. */
function clock() {
  vi.spyOn(performance, "now").mockReturnValue(0);
  let draw: FrameRequestCallback = () => undefined;
  vi.stubGlobal("requestAnimationFrame", (next: FrameRequestCallback) => {
    draw = next;
    return 1;
  });
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
  return (at: number) => {
    act(() => {
      draw(at);
    });
  };
}
const says = (box: HTMLElement) => box.querySelector(".scene-says")?.textContent;

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe.each(SCENES)(
  "$last",
  ({ Scene, names = REVIEWERS.map(([, name]) => name), first, last, steps }) => {
    it("holds its last moment with reduced motion: all lit, with a green tick", () => {
      reducedMotion(true);
      const frames = vi.spyOn(globalThis, "requestAnimationFrame");
      const { container } = render(<Scene />);
      expect(says(container)).toBe(last);
      expect(container.querySelectorAll(".journey-agent.lit")).toHaveLength(5);
      expect(container.querySelectorAll(".journey-mark.signed")).toHaveLength(1);
      expect(container.querySelector(".asks")).toBeNull();
      expect(frames).not.toHaveBeenCalled();
    });

    it("names what it goes past in order, and is only a picture", () => {
      reducedMotion(true);
      const { container } = render(<Scene />);
      const shown = [...container.querySelectorAll(".journey-agent")].map(
        (each) => each.textContent,
      );
      expect(shown).toEqual(names);
      expect(container.firstElementChild).toHaveAttribute("aria-hidden", "true");
    });

    it("tells the story in order, then starts again", () => {
      reducedMotion(false);
      const draw = clock();
      const { container } = render(<Scene />);
      const heard = [says(container)];
      for (let at = 0; at < 22_000 && heard.length <= steps; at += 250) {
        draw(at);
        const now = says(container);
        if (now !== heard.at(-1)) heard.push(now);
      }
      expect(heard).toHaveLength(steps + 1);
      expect([heard[0], heard.at(-2), heard.at(-1)]).toEqual([first, last, first]);
    });

    it("shows nothing as signed or done before the story says so", () => {
      reducedMotion(false);
      const draw = clock();
      const { container } = render(<Scene />);
      for (let at = 0; at < 22_000; at += 100) {
        draw(at);
        const ticks = container.querySelectorAll(".journey-mark.signed").length;
        expect(ticks).toBe(says(container) === last ? 1 : 0);
        if (says(container) === first) {
          expect(container.querySelector(".lit, .asks, .low, .now, .done")).toBeNull();
        }
      }
    });

    it("stops when someone asks for less motion while it's playing", () => {
      const change = reducedMotion(false);
      clock()(2000);
      const { container } = render(<Scene />);
      expect(says(container)).toBe(first);
      act(() => {
        change(true);
      });
      expect(says(container)).toBe(last);
    });
  },
);

it("only marks the reviewer that's below the quality threshold, once its score is in", () => {
  reducedMotion(false);
  const draw = clock();
  const { container } = render(<ModelScene />);
  const asks = () => [...container.querySelectorAll(".asks")].map((each) => each.textContent);
  draw(3500);
  expect(asks()).toEqual([]);
  draw(8000);
  expect(asks()).toEqual(["Solution reviewer"]);
  expect(says(container)).toBe("Solution reviewer is below the quality threshold");
});

it("leaves all three choices open until Alex picks one", () => {
  reducedMotion(false);
  const draw = clock();
  const { container } = render(<ReviewScene />);
  const picked = () =>
    [...container.querySelectorAll(".scene-step:not(.waiting)")].map((each) => each.textContent);
  draw(12_500);
  expect(says(container)).toBe("Review complete. Decision required.");
  expect(picked()).toEqual([]);
  draw(14_500);
  expect(picked()).toEqual(["Sign with conditions"]);
});

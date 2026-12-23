import { act, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TEAMS } from "../teams";
import { JourneyScene } from "./JourneyScene";
import { ModelScene } from "./ModelScene";
import { ReviewScene } from "./ReviewScene";

const SCENES = [
  { Scene: JourneyScene, first: "Sam sends in a design", last: "Alex signs it off" },
  { Scene: ReviewScene, first: "A design comes in", last: "Alex signs it" },
  { Scene: ModelScene, first: "Jordan checks model A", last: "Jordan switches to model B" },
];
const reducedMotion = (matches: boolean) => {
  vi.stubGlobal("matchMedia", () => ({ matches }));
};
const says = (box: HTMLElement) => box.querySelector(".scene-says")?.textContent;

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe.each(SCENES)("$last", ({ Scene, first, last }) => {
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

  it("names the five architects that are built, and nobody else, and is only a picture", () => {
    reducedMotion(true);
    const { container } = render(<Scene />);
    const names = [...container.querySelectorAll(".journey-agent")].map((each) => each.textContent);
    expect(names.toSorted()).toEqual(TEAMS.architecture.agents.map(([, name]) => name).toSorted());
    expect(container.firstElementChild).toHaveAttribute("aria-hidden", "true");
  });

  it("tells the story in order, then starts again", () => {
    reducedMotion(false);
    vi.spyOn(performance, "now").mockReturnValue(0);
    let draw: FrameRequestCallback = () => undefined;
    vi.stubGlobal("requestAnimationFrame", (next: FrameRequestCallback) => {
      draw = next;
      return 1;
    });
    vi.stubGlobal("cancelAnimationFrame", vi.fn());
    const { container } = render(<Scene />);
    const heard = [says(container)];
    for (let at = 0; at < 16_700; at += 250) {
      act(() => {
        draw(at);
      });
      const now = says(container);
      if (now !== heard.at(-1)) heard.push(now);
    }
    expect(heard).toHaveLength(7);
    expect([heard[0], heard[5], heard[6]]).toEqual([first, last, first]);
  });
});

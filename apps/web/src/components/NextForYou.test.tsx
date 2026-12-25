import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Home } from "../api";
import { aDesign } from "../test-utils/designs";
import { aRow, aStage } from "../test-utils/go-live";
import { NextForYou } from "./NextForYou";

const show = (over: Partial<NonNullable<Home["namedArchitect"]>>) =>
  render(
    <NextForYou
      after="D-1"
      home={() =>
        Promise.resolve({
          namedArchitect: { toSign: [], stopped: [], goLive: [], ...over },
        } as unknown as Home)
      }
    />,
  );

describe("What's next, once a reviewer has finished with one", () => {
  it("is the next design to decide, never the one they just did", async () => {
    show({
      toSign: ["D-1", "D-2"].map((id) => ({ ...aDesign({ id }), draft: null })),
      goLive: [aRow("D-7", "Shop assistant", aStage("sign", "architect", "Sign it"))],
    });
    expect(await screen.findByRole("link", { name: "Review and decide" })).toHaveAttribute(
      "href",
      "#/designs/D-2",
    );
    expect(screen.getByRole("link", { name: "1 more item on Home" })).toBeVisible();
  });

  it("says when nothing else needs them", async () => {
    show({});
    expect(await screen.findByRole("heading", { name: "Nothing else needs you" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Back to Home" })).toBeVisible();
  });
});

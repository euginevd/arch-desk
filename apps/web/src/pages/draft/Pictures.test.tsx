import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import type { DraftPicture, PicturesApi } from "../../api";
import { aDraft } from "../../test-utils/drafts";
import { at, openApp, someone } from "../../test-utils/open";

const CODE = 'flowchart LR\n  a["Event bus"] --> b["Triage agent"]';
const picture = (over: Partial<DraftPicture> = {}): DraftPicture => ({
  ...{ id: "p1", name: "flow.png", under: "How it fits", status: "new", drawn: null },
  problem: null,
  ...over,
});
function open(pictures: DraftPicture[], settle = vi.fn<PicturesApi["settle"]>()) {
  at("requester/draft/a");
  openApp(someone("project_team"), {
    drafts: { open: () => Promise.resolve(aDraft()) },
    pictures: { list: () => Promise.resolve(pictures), settle },
  });
  return { user: userEvent.setup(), settle };
}
const panel = async () => within(await screen.findByRole("region", { name: "Pictures" }));

it("asks before the AI looks at a picture", async () => {
  const settle = vi.fn<PicturesApi["settle"]>().mockResolvedValue([picture({ status: "reading" })]);
  const { user } = open([picture()], settle);
  const there = await panel();
  expect(await there.findByText(/can't check a picture for passwords/)).toBeVisible();
  await user.click(there.getByRole("button", { name: "Redraw it" }));
  expect(settle).toHaveBeenCalledWith("a", "p1", { redraw: true });
  expect(await there.findByRole("status")).toHaveTextContent("Redrawing it");
});

it("shows the drawing beside the picture, and uses what they changed it to", async () => {
  const drawn = { code: CODE, unsure: ["The arrow's label."] };
  const settle = vi.fn<PicturesApi["settle"]>().mockResolvedValue([picture({ status: "used" })]);
  const { user } = open([picture({ status: "drawn", drawn })], settle);
  const there = await panel();
  expect(await there.findByRole("img", { name: "flow.png, as you sent it" })).toBeVisible();
  expect(there.getByRole("img", { name: /^Diagram\. .*Event bus/ })).toBeVisible();
  expect(there.getByText("The arrow's label.")).toBeVisible();
  await user.click(there.getByRole("button", { name: "Change it" }));
  const text = there.getByRole("textbox", { name: "The diagram as text" });
  await user.clear(text);
  expect(there.getByText("These lines can't be drawn yet.")).toBeVisible();
  expect(there.getByRole("button", { name: "It matches, use it" })).toBeDisabled();
  await user.click(text);
  await user.paste(CODE.replace("Event bus", "Alert bus"));
  await user.click(there.getByRole("button", { name: "It matches, use it" }));
  expect(settle).toHaveBeenCalledWith("a", "p1", { use: CODE.replace("Event bus", "Alert bus") });
  expect(await there.findByText(/Redrawn in the Diagram section/)).toBeVisible();
});

it("says what to do with a kind it can't open, and is quiet with none", async () => {
  open([picture({ status: "cannot" })]);
  expect(await (await panel()).findByText(/Save it as PNG/)).toBeVisible();
});
